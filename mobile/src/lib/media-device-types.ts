import type { Draft, LocalMedia, PutFile } from './collection';
import type { Memory } from './page';
export interface MediaDevice {
  load(): Promise<Draft>;
  save(draft: Draft): Promise<void>;
  pick(existing: { kind: 'photo' | 'video' }[], memory: Memory, kind: 'photo' | 'video'): Promise<{ items: LocalMedia[]; messages: string[] }>;
  put: PutFile;
  discard(items: LocalMedia[]): Promise<void>;
  clear?(): Promise<void>;
}
