// 移行中の旧Storageの読み取りはここだけ。差分の写しが済んだら false にする。
// 本人による削除は、読み取りを止めた後も旧コピーを消す。
export const LEGACY_MEDIA_READS = true;

export function createLegacyMedia(storage) {
  return {
    async read(bucket, operation, ...args) {
      if (!LEGACY_MEDIA_READS || !storage) return { data: null, error: null };
      const result = await storage.from(bucket)[operation](...args);
      const status = Number(result.error?.statusCode ?? result.error?.status);
      if (status === 404 || result.error?.message === "Object not found") return { data: null, error: null };
      if (result.error) throw new Error("移行前のファイルを読み込めませんでした");
      return result;
    },
    async list(bucket, folder) {
      if (!LEGACY_MEDIA_READS || !storage) return [];
      return list(bucket, folder);
    },
    async purge(bucket, paths) {
      if (!storage || !paths.length) return;
      for (let i = 0; i < paths.length; i += 100) {
        const { error } = await storage.from(bucket).remove(paths.slice(i, i + 100));
        if (error) throw new Error("移行前のファイルを消せませんでした");
      }
    },
    async purgeFolder(bucket, folder) {
      if (!storage) return;
      // 消した分で offset がずれないよう、一覧を読み切ってから消す。
      for (let round = 0; round < 20; round++) {
        const entries = await list(bucket, folder);
        if (!entries.length) return;
        for (const entry of entries) {
          if (entry.id === null) await this.purgeFolder(bucket, `${folder}/${entry.name}`);
        }
        await this.purge(bucket, entries.filter((e) => e.id !== null).map((e) => `${folder}/${e.name}`));
      }
      throw new Error("移行前のファイルを消しきれませんでした");
    },
  };

  async function list(bucket, folder) {
    const entries = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await storage.from(bucket).list(folder, { limit: 1000, offset, sortBy: { column: "name", order: "asc" } });
      if (error) throw new Error("移行前のファイル一覧を読めませんでした");
      entries.push(...(data ?? []));
      if (!data || data.length < 1000) return entries;
    }
  }
}
