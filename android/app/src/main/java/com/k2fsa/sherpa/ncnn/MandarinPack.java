package com.k2fsa.sherpa.ncnn;

import java.io.*;
import java.util.*;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/** Immutable versioned model cache. Only trusted model data is extracted. No executable content. */
public final class MandarinPack {
    public static final String URL="https://github.com/QTE1/zhidu-android/releases/download/v3.19.2/Zhidu-Mandarin-1.zip";
    public static final long LENGTH=22887304L;
    private static final String ARCHIVE_SHA="5f830d5945425e33a95c5a34fc2ed9ac7b91051ccd0cd184ef6e4216a7f99860";
    private static final class Item {
        final String name,sha;
        final long bytes;
        Item(String name,long bytes,String sha){this.name=name;this.bytes=bytes;this.sha=sha;}
    }
    private static final Item[] FILES={
        new Item("decoder_jit_trace-pnnx.ncnn.bin",3548808L,"efe0670c3303ddb5988885b9004c0dc7df1a7c77dad0aad4ee2bc00b904fe4fd"),
        new Item("decoder_jit_trace-pnnx.ncnn.param",438L,"2e72cd5dfd2299150b3e7389c5a97ecd8dee6f937e77162294646ae3d91c0b17"),
        new Item("encoder_jit_trace-pnnx.ncnn.bin",17353204L,"ab6627f0bad28738e3a4a7ea0c6dbb7c231f18e1f16c7454465dae22557eb6ce"),
        new Item("encoder_jit_trace-pnnx.ncnn.param",131638L,"461946e4d609c50ad56e05997e8b0574b85c5a054c97078f9774ba2f288d1515"),
        new Item("joiner_jit_trace-pnnx.ncnn.bin",3875600L,"837f13b40a01ff8af10bbe33d32fb0273d46f7470ac9fc6e242980c80d8d86dc"),
        new Item("joiner_jit_trace-pnnx.ncnn.param",489L,"8f01409278f72e8ab5c5fe3c94ffe1c7c533ceaa25965887cb56bb9314b2b8ea"),
        new Item("tokens.txt",48697L,"8b294db9045d6e5f94647f4c1eec1af4da143a75053c399611444b378ff966ac"),
    };
    public interface Progress {void onBytes(long count,long total) throws IOException;}
    private final File root;
    private volatile File verified;
    public MandarinPack(File root){this.root=root;}

    private static MessageDigest sha(){
        try{return MessageDigest.getInstance("SHA-256");}
        catch(NoSuchAlgorithmException impossible){throw new IllegalStateException(impossible);}
    }
    private static String hex(byte[] digest){
        StringBuilder out=new StringBuilder(digest.length*2);
        for(byte b:digest)out.append(Character.forDigit((b>>>4)&15,16)).append(Character.forDigit(b&15,16));
        return out.toString();
    }
    private static String copy(InputStream in,File dst,long limit,Progress callback)throws IOException{
        byte[] buf=new byte[65536];
        MessageDigest md=sha();
        long read=0;
        try(FileOutputStream out=dst==null?null:new FileOutputStream(dst)){
            int n;
            while((n=in.read(buf))!=-1){
                if(Thread.currentThread().isInterrupted())throw new InterruptedIOException("已取消语音资源准备");
                read+=n;
                if(read>limit)throw new IOException("资源包长度异常");
                md.update(buf,0,n);
                if(out!=null)out.write(buf,0,n);
                if(callback!=null)callback.onBytes(read,limit);
            }
            if(out!=null)out.getFD().sync();
        }
        return hex(md.digest());
    }
    private static boolean valid(File dir){
        try{
            for(Item f:FILES){
                File data=new File(dir,f.name);
                if(!data.isFile()||data.length()!=f.bytes)return false;
                try(InputStream input=new FileInputStream(data)){
                    if(!f.sha.equals(copy(input,null,f.bytes,null)))return false;
                }
            }
            return true;
        }catch(IOException e){return false;}
    }
    public File ready(){
        File cached=verified;
        if(cached!=null&&cached.isDirectory()){
            boolean present=true;
            for(Item f:FILES)if(new File(cached,f.name).length()!=f.bytes){present=false;break;}
            if(present)return cached;
        }
        File[] dirs=root.listFiles();
        if(dirs!=null)for(File d:dirs){
            if(d.getName().startsWith("zh-v1-")&&d.isDirectory()&&valid(d)){
                verified=d;return d;
            }
        }
        return null;
    }
    public File require()throws IOException{
        File dir=ready();
        if(dir==null)throw new IOException("请先下载或导入本机中文语音包");
        return dir;
    }

    public synchronized void install(InputStream source,boolean fromUser,Progress progress)throws IOException{
        if(source==null)throw new IOException("无法读取资源包");
        if(!root.isDirectory()&&!root.mkdirs())throw new IOException("无法建立语音资源目录");
        final String id=UUID.randomUUID().toString();
        File archive=File.createTempFile("download-", ".part",root);
        File stage=new File(root,"staging-"+id);
        File target=new File(root,"zh-v1-"+id);
        boolean published=false;
        try{
            String hash=copy(source,archive,fromUser?80L*1024*1024:LENGTH,progress);
            if(!fromUser&&(archive.length()!=LENGTH||!ARCHIVE_SHA.equals(hash)))
                throw new IOException("下载不完整或校验失败，请重试");
            if(!stage.mkdir())throw new IOException("无法建立语音校验目录");
            try(ZipFile zip=new ZipFile(archive)){
                String prefix=zip.getEntry("assets/mandarin/tokens.txt")!=null?"assets/mandarin/":"";
                // Names are fixed in the signed APK. Never use a ZIP path for an output path.
                for(Item f:FILES){
                    ZipEntry e=zip.getEntry(prefix+f.name);
                    if(e==null||e.isDirectory()||e.getSize()!=f.bytes)throw new IOException("文件缺少模型或版本不兼容");
                    try(InputStream in=zip.getInputStream(e)){
                        if(!f.sha.equals(copy(in,new File(stage,f.name),f.bytes,null)))
                            throw new IOException("语音文件校验失败，请换用官方资源包");
                    }
                }
            }
            if(Thread.currentThread().isInterrupted())throw new InterruptedIOException("已取消语音资源准备");
            if(!stage.renameTo(target))throw new IOException("无法完成安装，请检查剩余空间");
            published=true;
            verified=target;
        }finally{
            // Only disposable files created by this invocation inside the private
            // cache. Never touch the selected source, user data or an earlier model.
            archive.delete();
            if(!published){
                for(Item item:FILES)new File(stage,item.name).delete();
                stage.delete();
            }
        }
    }
}
