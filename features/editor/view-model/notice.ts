export type NoticeTone = 'success' | 'error' | 'info';
/** A user-facing outcome. `id` changes on every notice, so repeats are shown again. */
export type Notice = { id: number; text: string; tone: NoticeTone };
export type Notify = (text: string, tone?: NoticeTone) => void;
