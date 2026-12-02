export interface NoteTilt {
  readonly rotateY: number;
  readonly rotateX: number;
}

export function parseNoteTilt(transform: string): NoteTilt | null;
