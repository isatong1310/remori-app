import { ApiError, type CallApi } from './api';
type State={checked:boolean;busy:boolean;remoteDeleted:boolean;done:boolean;error:string|null};
// 成功の返答と端末の片付けを分ける。片付けだけ失敗してもDELETEを繰り返さない。
export class AccountDeletion {
  private state:State={checked:false,busy:false,remoteDeleted:false,done:false,error:null};
  private listeners=new Set<()=>void>();
  private acting=false;
  constructor(private config:{api:CallApi;cleanup:()=>Promise<void>;accepted?:()=>void}){}
  getSnapshot=()=>this.state;
  subscribe=(listener:()=>void)=>{this.listeners.add(listener);return()=>{this.listeners.delete(listener);};};
  private patch(values:Partial<State>){this.state={...this.state,...values};this.listeners.forEach(listener=>listener());}
  check=(checked:boolean)=>{if(!this.acting&&!this.state.remoteDeleted)this.patch({checked});};
  remove=async()=>{
    if(this.acting||this.state.done||!this.state.checked)return;
    this.acting=true;this.patch({busy:true,error:null});
    try{
      if(!this.state.remoteDeleted){
        const result=await this.config.api<{ok:boolean}>('/api/account',{method:'DELETE',body:{confirm:true}});
        if(result.ok!==true)throw new ApiError('うまくいかなかったみたい。もう一度、試してみよう。',502);
        this.patch({remoteDeleted:true});this.config.accepted?.();
      }
      await this.config.cleanup();this.patch({done:true});
    }catch(error){this.patch({error:error instanceof Error?error.message:'うまくいかなかったみたい。もう一度、試してみよう。'});}
    finally{this.acting=false;this.patch({busy:false});}
  };
}
