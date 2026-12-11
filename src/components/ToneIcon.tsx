import { BarChart2, Calendar, Table2, UserCheck } from 'lucide-react';
import type { AccentTone, ColumnType } from '../types/dataset';

interface ToneIconProps {
  kind: ColumnType;
  tone: AccentTone;
  size?: 'sm' | 'md';
}

const TONE_CLASSES: Record<AccentTone, { bg: string; fg: string }> = {
  teal: { bg: 'bg-[#D6F0E8]', fg: 'text-[#0D7A74]' },
  coral: { bg: 'bg-[#FEE8E3]', fg: 'text-[#E86452]' },
  amber: { bg: 'bg-[#FEF3D6]', fg: 'text-[#D98218]' },
  sage: { bg: 'bg-[#E1F4E7]', fg: 'text-[#3B9A62]' },
};

export function ToneIcon({ kind, tone, size = 'md' }: ToneIconProps) {
  const palette = TONE_CLASSES[tone];
  const boxSize = size === 'sm' ? 'h-6 w-6 rounded-md' : 'h-10 w-10 rounded-lg';
  const iconSize = size === 'sm' ? 'h-3.5 w-3.5' : 'h-4.5 w-4.5';

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center ${boxSize} ${palette.bg} ${palette.fg}`}
      aria-hidden="true"
    >
      {kind === 'numeric' && <BarChart2 className={iconSize} strokeWidth={2.2} />}
      {kind === 'categorical' && <Table2 className={iconSize} strokeWidth={2} />}
      {kind === 'datetime' && <Calendar className={iconSize} strokeWidth={2} />}
      {kind === 'identifier' && <UserCheck className={iconSize} strokeWidth={2} />}
    </span>
  );
}
