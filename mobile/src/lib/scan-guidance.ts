export function scanGuidance(platform: string) {
  return `${platform === 'android' ? 'Androidの背面のまんなか' : 'iPhoneの上のほう'}を、そっと近づけてね。`;
}
