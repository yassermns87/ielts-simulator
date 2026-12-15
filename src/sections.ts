import { BookOpen, Headphones, Mic, PenLine, type LucideIcon } from 'lucide-react';

export const SECTIONS = ['listening', 'reading', 'writing', 'speaking'] as const;
export type Section = (typeof SECTIONS)[number];

export function isSection(value: string | undefined): value is Section {
  return !!value && (SECTIONS as readonly string[]).includes(value);
}

export interface SectionInfo {
  label: string;
  icon: LucideIcon;
  duration: string;
  shape: string;
}

export const SECTION_INFO: Record<Section, SectionInfo> = {
  listening: { label: 'Listening', icon: Headphones, duration: '30 min + 2 min check', shape: '4 parts · 40 questions' },
  reading: { label: 'Reading', icon: BookOpen, duration: '60 min', shape: '3 passages · 40 questions' },
  writing: { label: 'Writing', icon: PenLine, duration: '60 min', shape: '2 tasks' },
  speaking: { label: 'Speaking', icon: Mic, duration: '11–14 min', shape: '3 parts' },
};
