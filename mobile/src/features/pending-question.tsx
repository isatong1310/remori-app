import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Text } from '../components/talk-ui';
import { openGrantMemory } from '../lib/open-grant';
import type { CallApi } from '../lib/api';
import { theme as t } from '../theme';

// 問いもREMORIの中身。底へのタッチの期限が切れたら表示から消す。
export function PendingQuestion({ api, userId, pageId }: { api: CallApi; userId?: string; pageId?: string }) {
  const [value,setValue]=useState<{ownerId:string;question:string|null}|null>(null);
  const [lockedOwner,setLockedOwner]=useState<string|null>(null);
  const hadQuestion=useRef(false);
  const question=value?.ownerId===userId?value?.question:null;
  useEffect(()=>{
    if(!userId)return;
    const controller=new AbortController();
    hadQuestion.current=false;
    const grant=openGrantMemory.read(userId);
    if(grant) void api<{question:string|null}>(`/api/kizuki${pageId?`?pageId=${encodeURIComponent(pageId)}`:''}`,{proof:grant.token,signal:controller.signal})
      .then(result=>{if(!controller.signal.aborted&&openGrantMemory.read(userId)){hadQuestion.current=!!result.question;setValue({ownerId:userId,question:result.question});setLockedOwner(null);}}).catch(()=>{if(!controller.signal.aborted)setValue(null);});
    const timer=setInterval(()=>{if(!openGrantMemory.read(userId)){controller.abort();setValue(null);setLockedOwner(hadQuestion.current ? userId : null);}},500);
    return()=>{controller.abort();clearInterval(timer);};
  },[api,userId,pageId]);
  if(!question)return lockedOwner === userId?<Text style={{color:t.color.muted,fontSize:13,lineHeight:22}}>持っていった問いは、REMORIの底にタッチしてから見られるよ。</Text>:null;
  return <QuestionPreview question={question}/>;
}
export function QuestionPreview({question}:{question:string}) {
  return <View testID="pending-question" style={{padding:16,gap:8,borderWidth:1,borderColor:t.color.line,borderRadius:18}}>
    <Text accessibilityRole="header">この思い出で、ぼくが聞きたいこと</Text>
    <Text style={{lineHeight:26}}>{question}</Text>
    <Text style={{color:t.color.muted,fontSize:13,lineHeight:22}}>振り返りで、この思い出の場面といっしょに聞くね。</Text>
  </View>;
}
