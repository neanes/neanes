import { ContentChangeTracker } from '@/services/ContentChangeTracker';

import type { AddToCollectionCommandArgs } from './commands/AddToCollectionCommand';
import { AddToCollectionCommand } from './commands/AddToCollectionCommand';
import type { RemoveFromCollectionCommandArgs } from './commands/RemoveFromCollectionCommand';
import { RemoveFromCollectionCommand } from './commands/RemoveFromCollectionCommand';
import type { ReplaceElementInCollectionCommandArgs } from './commands/ReplaceElementInCollectionCommand';
import { ReplaceElementInCollectionCommand } from './commands/ReplaceElementInCollectionCommand';
import type { UpdatePropertiesCommandArgs } from './commands/UpdatePropertiesCommand';
import { UpdatePropertiesCommand } from './commands/UpdatePropertiesCommand';

export interface Command {
  // Report actual content changes so empty operations do not advance revisions.
  execute(): boolean;
  undo(): boolean;
  redo(): boolean;
  // The objects whose state the command changes, or null (or no method) when
  // unknown. Incremental layout relies on this to find changed paragraphs.
  affectedObjects?(): readonly object[] | null;
}

export function getAffectedObjects(command: Command) {
  return command.affectedObjects?.() ?? null;
}

// Receives the objects changed by an executed, undone or redone command, or
// null when they are unknown.
type ChangeListener = (affected: readonly object[] | null) => void;

/**
 * Makes commands that complete an edit, after its own commands have run. They
 * join the edit's undo step.
 */
type FollowUp = () => Command[];

interface HistoryEntry {
  commands: Command[];
  beforeStateId: number;
  afterStateId: number;
}

interface CommandMap<T> {
  'update-properties': UpdatePropertiesCommandArgs<T>;
  'add-to-collection': AddToCollectionCommandArgs<T>;
  'replace-element-in-collection': ReplaceElementInCollectionCommandArgs<T>;
  'remove-from-collection': RemoveFromCollectionCommandArgs<T>;
}

export class CommandFactory<T> {
  constructor(
    private readonly createPropertyCommand: (
      args: UpdatePropertiesCommandArgs<T>,
    ) => Command = (args) => new UpdatePropertiesCommand(args),
  ) {}

  public create<K extends keyof CommandMap<T>>(
    key: K,
    args: CommandMap<T>[K],
  ): Command {
    switch (key) {
      case 'update-properties':
        return this.createPropertyCommand(
          args as UpdatePropertiesCommandArgs<T>,
        );
      case 'add-to-collection':
        return new AddToCollectionCommand(
          args as AddToCollectionCommandArgs<T>,
        );
      case 'replace-element-in-collection':
        return new ReplaceElementInCollectionCommand(
          args as ReplaceElementInCollectionCommandArgs<T>,
        );
      case 'remove-from-collection':
        return new RemoveFromCollectionCommand(
          args as RemoveFromCollectionCommandArgs<T>,
        );
      default:
        throw `Unknown command key: ${key}`;
    }
  }
}

export interface HistoryState {
  readonly canUndo: boolean;
  readonly canRedo: boolean;
}

type HistoryListener = (state: HistoryState) => void;

export class CommandService {
  private commandHistory: HistoryEntry[] = [];
  private index: number = -1;

  private listeners = new Set<HistoryListener>();
  private changeListeners = new Set<ChangeListener>();

  constructor(
    private contentChanges = new ContentChangeTracker(),
    // Run in order, each after the changes of the one before.
    private readonly followUps: readonly FollowUp[] = [],
  ) {}

  private get canUndo() {
    return this.index > -1;
  }

  private get canRedo() {
    return this.index < this.commandHistory.length - 1;
  }

  public subscribe(listener: HistoryListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public subscribeChanges(listener: ChangeListener): () => void {
    this.changeListeners.add(listener);
    return () => {
      this.changeListeners.delete(listener);
    };
  }

  private notifyChanged(command: Command) {
    if (this.changeListeners.size === 0) {
      return;
    }
    const affected = getAffectedObjects(command);
    for (const listener of this.changeListeners) {
      listener(affected);
    }
  }

  private get state(): HistoryState {
    return { canUndo: this.canUndo, canRedo: this.canRedo };
  }

  private notify() {
    const state = this.state;
    for (const listener of this.listeners) {
      listener(state);
    }
  }

  public execute(command: Command, noHistory: boolean = false) {
    this.executeAsBatch([command], noHistory);
  }

  public executeAsBatch(batch: Command[], noHistory: boolean = false) {
    const beforeStateId = this.contentChanges.stateId;
    const applied = this.run(batch);
    if (applied.length === 0) {
      return;
    }
    try {
      if (!noHistory) {
        for (const followUp of this.followUps) {
          applied.push(...this.run(followUp()));
        }
      }
    } finally {
      // The edit itself is applied, so record it even if the follow-up fails.
      this.contentChanges.markChanged();

      // Remove everything after the current index
      // and push the new commands
      if (!noHistory) {
        this.commandHistory = this.commandHistory.slice(0, this.index + 1);
        this.commandHistory.push({
          commands: applied,
          beforeStateId,
          afterStateId: this.contentChanges.stateId,
        });
        this.index++;
        this.notify();
      }
    }
  }

  // Runs the commands and returns those that changed something.
  private run(batch: Command[]) {
    const applied: Command[] = [];
    try {
      for (const command of batch) {
        if (command.execute()) {
          applied.push(command);
        }
      }
    } catch (error) {
      // The failing command or earlier commands may already have changed data.
      this.contentChanges.markChanged();
      for (const command of batch) {
        this.notifyChanged(command);
      }
      throw error;
    }
    for (const command of applied) {
      this.notifyChanged(command);
    }
    return applied;
  }

  public undo() {
    if (this.canUndo) {
      this.replay(this.commandHistory[this.index], 'undo');
      this.index--;
      this.notify();
    }
  }

  public redo() {
    if (this.canRedo) {
      this.replay(this.commandHistory[this.index + 1], 'redo');
      this.index++;
      this.notify();
    }
  }

  public clearHistory() {
    this.commandHistory.splice(0, this.commandHistory.length);
    this.index = -1;

    this.notify();
  }

  private replay(entry: HistoryEntry, direction: 'undo' | 'redo') {
    const commands =
      direction === 'undo' ? entry.commands.toReversed() : entry.commands;
    let changed = false;
    try {
      for (const command of commands) {
        changed = command[direction]() || changed;
        this.notifyChanged(command);
      }
    } catch (error) {
      this.contentChanges.markChanged();
      for (const command of commands) {
        this.notifyChanged(command);
      }
      throw error;
    }
    if (changed) {
      this.contentChanges.restoreState(
        direction === 'undo' ? entry.afterStateId : entry.beforeStateId,
        direction === 'undo' ? entry.beforeStateId : entry.afterStateId,
      );
    }
  }
}
