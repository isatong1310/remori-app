type Response = { actionIdentifier: string; notification: { request: { identifier: string; content: { data?: unknown } } } };
const id = /^[a-zA-Z0-9_-]{1,128}$/;
// 任意のURLや動画URLは使わず、旅のIDだけを既存の保護された画面へ渡す。
export function notificationTarget(response: Response, defaultAction: string) {
  if (response.actionIdentifier !== defaultAction) return null;
  const data = response.notification.request.content.data;
  if (!data || typeof data !== 'object') return null;
  const value = data as Record<string, unknown>;
  if (value.kind !== 'video-ready' || typeof value.pageId !== 'string' || !id.test(value.pageId) || typeof value.ownerId !== 'string' || !id.test(value.ownerId)) return null;
  return { pageId: value.pageId, ownerId: value.ownerId, requestId: response.notification.request.identifier };
}
