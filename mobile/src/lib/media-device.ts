import * as ImagePicker from 'expo-image-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { createUploadTask, FileSystemUploadType, FileSystemSessionType } from 'expo-file-system/legacy';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Video, getVideoMetaData } from 'react-native-compressor';
import { compressVideoToFit, mediaPreparationMessage, photoResize } from './media-preparation';
import { emptyDraft, MEDIA_LIMITS, remainingMedia, selectionError, unreadable, validateFile, type Draft, type LocalMedia } from './collection';
import { exifDate, pickTakenAt, videoCreatedAt } from './media-time';
import type { MediaDevice } from './media-device-types';
import { networkMessage } from './api';

export function createMediaDevice(userId: string, pageId: string): MediaDevice {
  // 他のアカウントの選択を表示・再送しない。IDは認証結果と検査済みのNFCから受け取る。
  if (![userId,pageId].every((value) => /^[a-zA-Z0-9_-]+$/.test(value))) throw new Error('Invalid draft owner');
  const directory = new Directory(Paths.document, 'pending-media', userId, pageId);
  const slots = [new File(directory,'draft-0.json'),new File(directory,'draft-1.json')];
  let version = 0;
  return {
    async load() {
      const snapshots: { version:number; draft:Draft }[] = [];
      for (const slot of slots) {
        if (!slot.exists) continue;
        try {
          const value = JSON.parse(await slot.text());
          if (Number.isSafeInteger(value.version) && Array.isArray(value.draft?.items) && value.draft.items.length <= MEDIA_LIMITS.maxItems && (value.draft.order === null || Array.isArray(value.draft.order)) && value.draft.items.every((item:LocalMedia) => typeof item.uri === 'string' && item.uri.startsWith(directory.uri + '/'))) snapshots.push(value);
        } catch { /* 書き込み途中なら、もう一方の完成した記録を使う。 */ }
      }
      snapshots.sort((a,b) => b.version - a.version);
      version = snapshots[0]?.version ?? 0;
      return snapshots[0]?.draft ?? emptyDraft();
    },
    async save(draft) {
      directory.create({ intermediates:true, idempotent:true });
      // 二つの記録を交互に書く。強制終了しても前の完成した記録を残す。
      const next = version + 1;
      slots[next % 2].write(JSON.stringify({version:next,draft})); version = next;
    },
    async pick(existing, memory, kind) {
      const slots = remainingMedia(existing), remaining = kind === 'photo' ? slots.photoSlots : slots.videoSlots;
      if (remaining <= 0) return { items:[],messages:[kind === 'photo' ? '写真と動画は、あわせて20までだよ' : '動画は3本まで、写真とあわせて20までだよ'] };
      // AndroidのPhoto Picker・iOSのPHPicker。写真全体への権限は先に要求しない。
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes:kind === 'photo' ? ['images'] : ['videos'], allowsMultipleSelection:true, selectionLimit:remaining, orderedSelection:true, allowsEditing:false, quality:1, exif:true, preferredAssetRepresentationMode:ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current, legacy:false });
      if (result.canceled) return { items:[],messages:[] };
      const items:LocalMedia[] = [], messages:string[] = [];
      directory.create({intermediates:true,idempotent:true});
      for (const [index, asset] of result.assets.entries()) {
        const label = `${asset.fileName || `${index + 1}番目の${kind === 'photo' ? '写真' : '動画'}`}：`;
        let prepared: File | undefined;
        try {
          const file = new File(asset.uri);
          const actualKind = asset.type === 'video' ? 'video' : asset.type === 'image' ? 'photo' : null;
          if (actualKind !== kind) { messages.push(label + unreadable); continue; }
          const countError = selectionError([...existing, ...items, { kind }]);
          if (countError) { messages.push(label + countError); continue; }
          const contentType = kind === 'photo' ? 'image/jpeg' : 'video/mp4';
          const durationSec = kind === 'video' ? Number((await getVideoMetaData(asset.uri)).duration) : null;
          if (kind === 'video') {
            const problem = validateFile({ contentType, size: 1, durationSec });
            if (problem) { messages.push(label + problem); continue; }
          }
          let taken = exifDate(asset.exif);
          if (kind === 'video') {
            const handle = file.open();
            try { taken = await videoCreatedAt(file.size, async (offset,length) => { handle.offset = offset; const bytes = handle.readBytes(length); return new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength); }); }
            finally { handle.close(); }
          }
          // Pickerの一時コピーは更新日時が「今」になるため、その時刻を撮影日時として使わない。
          const modified = exifDate({CreateDate:asset.exif?.DateTime});
          const takenAt = pickTakenAt([{date:taken,trusted:true},{date:modified,trusted:false}],memory.start_date,memory.end_date);
          if (kind === 'photo') {
            const context = ImageManipulator.manipulate(asset.uri);
            try {
              context.resize(photoResize(asset.width, asset.height));
              const image = await context.renderAsync();
              try { prepared = new File((await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.85 })).uri); }
              finally { image.release(); }
            } finally { context.release(); }
          } else {
            prepared = new File(await compressVideoToFit(asset.uri,
              (uri, profile) => Video.compress(uri, { ...profile, compressionMethod: 'manual', minimumFileSizeForCompress: 0 }),
              uri => new File(uri).size, uri => { const cache = new File(uri); if (cache.exists) cache.delete(); }));
          }
          const size = prepared.size;
          const problem = validateFile({ contentType, size, durationSec });
          if (problem) { messages.push(label + problem); continue; }
          const key = `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
          const local = new File(directory,`${key}.${kind === 'photo' ? 'jpg' : 'mp4'}`);
          prepared.copy(local);
          items.push({key,uri:local.uri,name:local.name,contentType,size,kind,takenAt,durationSec});
        } catch (error) { messages.push(label + mediaPreparationMessage(error, kind)); }
        finally { if (prepared && prepared.uri !== asset.uri && prepared.exists) { try { prepared.delete(); } catch { /* キャッシュはOSの後片づけに任せる。 */ } } }
      }
      return {items,messages:[...new Set(messages)]};
    },
    async put(url,item,signal,onProgress) {
      if (signal.aborted) throw new DOMException('Aborted','AbortError');
      let stopped = false;
      // ファイルそのものを送る。S3の署名URLにもmultipartの包みを混ぜない。
      const task = createUploadTask(url, item.uri, { httpMethod: 'PUT', uploadType: FileSystemUploadType.BINARY_CONTENT, sessionType: FileSystemSessionType.FOREGROUND, headers: { 'Content-Type': item.contentType } }, progress => {
        if (!stopped && !signal.aborted) onProgress?.(progress.totalBytesSent, progress.totalBytesExpectedToSend);
      });
      const abort = () => { stopped = true; void task.cancelAsync().catch(() => {}); }; signal.addEventListener('abort',abort);
      const timer = setTimeout(abort,120_000);
      try {
        // 署名URLへの送信にはログインのBearerを付けない。
        const response = await task.uploadAsync();
        if (stopped || !response || response.status < 200 || response.status >= 300) throw new Error(networkMessage);
      } catch { throw new Error(networkMessage); }
      finally { stopped = true; clearTimeout(timer); signal.removeEventListener('abort',abort); }
    },
    async discard(items) { for (const item of items) { if (item.uri.startsWith(directory.uri + '/')) { const file = new File(item.uri); if (file.exists) file.delete(); } } },
    async clear() { if (directory.exists) directory.delete(); version = 0; },
  };
}
