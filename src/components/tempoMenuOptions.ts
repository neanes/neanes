import { TempoSign } from '@/models/Neumes';

/** The tempo signs with their icons, fastest first. */
export const tempoMenuOptions = [
  { neume: TempoSign.VeryQuick, icon: 'agogi-poli-gorgi' },
  { neume: TempoSign.Quicker, icon: 'agogi-gorgoteri' },
  { neume: TempoSign.Quick, icon: 'agogi-gorgi' },
  { neume: TempoSign.Medium, icon: 'agogi-mesi' },
  { neume: TempoSign.Moderate, icon: 'agogi-metria' },
  { neume: TempoSign.Slow, icon: 'agogi-argi' },
  { neume: TempoSign.Slower, icon: 'agogi-argoteri' },
  { neume: TempoSign.VerySlow, icon: 'agogi-poli-argi' },
];
