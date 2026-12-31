import {expect,it} from 'vitest'
import {feedRelease,mirrorBase,mirrorRelease,parseRelease,validRepo} from '../../src/lib/githubRelease'
const repo='example/zhidu-android-releases'
const release=(tag:string,name='Zhidu.apk')=>({tag_name:tag,assets:[{name,browser_download_url:'https://github.com/'+repo+'/releases/download/'+tag+'/'+name}]})
it('accepts only an unambiguous APK belonging to the configured repository and tag',()=>{
 const newer=release('v3.5.2')
 expect(parseRelease(repo,newer,'3.5.1').url).toBe(newer.assets[0].browser_download_url)
 expect(()=>parseRelease('other/repo',newer)).toThrow()
 expect(()=>parseRelease(repo,{...newer,tag_name:'v3.6'})).toThrow()
 expect(()=>parseRelease(repo,{...newer,prerelease:true})).toThrow()
 expect(()=>parseRelease(repo,{...newer,assets:[...newer.assets,...newer.assets]})).toThrow()
 expect(()=>parseRelease(repo,release('v3.5.2','file.exe'))).toThrow()
 expect(validRepo('example/..')).toBe(false)
})
it('compares major, minor and patch versions numerically and does not offer downgrades',()=>{
 for(const tag of ['v3.5','3.5.0','v3.5.1','v2.99.99'])expect(parseRelease(repo,release(tag),'3.5.1').url).toBe('')
 for(const tag of ['3.5.2','v3.10.0','v4.0'])expect(parseRelease(repo,release(tag),'3.5.1').url).toContain('github.com')
})
const atom=(tags:string[])=>'<?xml version="1.0" encoding="UTF-8"?><feed xmlns="http://www.w3.org/2005/Atom">'+tags.map(tag=>
 '<entry><id>tag:github.com,2008:Repository/1503888494/'+tag+'</id><updated>2026-12-20T03:22:49Z</updated>'+
 '<link rel="alternate" type="text/html" href="https://github.com/'+repo+'/releases/tag/'+tag+'"/><title>'+tag+'</title></entry>').join('')+'</feed>'
it('reads the newest version tag from the release Atom feed and keeps the APK URL rules',()=>{
 const r=feedRelease(repo,atom(['v3.8.1','v3.8.0']))
 const url='https://github.com/'+repo+'/releases/download/v3.8.1/Zhidu-3.8.1.apk'
 expect(r.tag_name).toBe('v3.8.1')
 expect(r.assets?.[0]).toEqual({name:'Zhidu-3.8.1.apk',browser_download_url:url})
 expect(parseRelease(repo,r,'3.8').url).toBe(url)
 expect(parseRelease(repo,r,'3.8.1').url).toBe('')
})
it('skips feed entries that are not version tags and pads a missing patch number',()=>{
 expect(feedRelease(repo,atom(['nightly','v3.9'])).assets?.[0]).toEqual({name:'Zhidu-3.9.0.apk',browser_download_url:'https://github.com/'+repo+'/releases/download/v3.9/Zhidu-3.9.0.apk'})
 expect(()=>feedRelease(repo,atom([]))).toThrow()
 expect(()=>feedRelease(repo,'<html>rate limited</html>')).toThrow()
})
it('accepts the built-in mirror manifest only for the matching domestic APK URL',()=>{
 const builtin='QTE1/zhidu-android'
 const doc=(version:string,apk=mirrorBase+'Zhidu-'+version+'.apk')=>({version,apk})
 expect(mirrorRelease(builtin,doc('3.8.3'),'3.8.2')).toEqual({tag:'v3.8.3',url:mirrorBase+'Zhidu-3.8.3.apk'})
 expect(mirrorRelease(builtin,{version:'v3.8.3',apk:mirrorBase+'Zhidu-3.8.3.apk'},'3.8.2')).toEqual({tag:'v3.8.3',url:mirrorBase+'Zhidu-3.8.3.apk'})
 expect(mirrorRelease(builtin,doc('3.8.3'),'3.8.3').url).toBe('')
 expect(mirrorRelease(builtin,doc('3.8.3'),'3.8.4').url).toBe('')
 expect(()=>mirrorRelease(builtin,doc('3.8.3','https://evil.example/Zhidu-3.8.3.apk'))).toThrow()
 expect(()=>mirrorRelease(builtin,{version:'3.8.3',apk:mirrorBase+'Zhidu-3.8.2.apk'})).toThrow()
 expect(()=>mirrorRelease('other/zhidu-android',doc('3.8.3'))).toThrow()
 expect(()=>mirrorRelease(builtin,{version:'nightly',apk:mirrorBase+'Zhidu-3.8.3.apk'})).toThrow()
 expect(()=>mirrorRelease(builtin,null)).toThrow()
})