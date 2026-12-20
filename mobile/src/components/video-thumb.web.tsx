export function VideoThumb({ uri }: { uri:string }) {
  return <video src={`${uri}#t=0.1`} muted playsInline preload="metadata" style={{width:'100%',height:'100%',objectFit:'cover',pointerEvents:'none'}} />;
}
