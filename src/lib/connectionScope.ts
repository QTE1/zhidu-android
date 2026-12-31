import type {ConnectionSlot} from './modelApi'

// Keep the original Android keystore entry in place for its owner. Later
// accounts get distinct names even when both use the same provider URL.
export function reserveLegacyConnections(){
 if(typeof localStorage==='undefined')return
 const owner=localStorage.getItem('zhidu.study.owner.v1')||localStorage.getItem('zhidu.vault.activeUid')||localStorage.getItem('zhidu.account.auto')||'guest'
 for(const name of ['voice','handoff']){
  const key='zhidu.connection.'+name
  if(localStorage.getItem(key)&&!localStorage.getItem(key+'.owner'))localStorage.setItem(key+'.owner',owner)
 }
}
export function connectionScope(slot:ConnectionSlot){
 if(typeof localStorage==='undefined')return slot
 const owner=localStorage.getItem('zhidu.study.owner.v1')
 const uid=localStorage.getItem('zhidu.vault.activeUid')
 if(localStorage.getItem('zhidu.study.transfer.v1')||localStorage.getItem('zhidu.study.logoutPending.v1')||
   (owner&&owner!==uid))throw Error('请先登录对应账号，再使用独立连接。')
 const id=uid||'guest'
 if(!/^[a-zA-Z0-9_-]{1,80}$/.test(id)||!['voice','handoff'].includes(slot))throw Error('连接标识无效。')
 const marker='zhidu.connection.'+slot+'.owner'
 if(!localStorage.getItem(marker))localStorage.setItem(marker,id)
 return localStorage.getItem(marker)===id?slot:slot+'@'+id
}
