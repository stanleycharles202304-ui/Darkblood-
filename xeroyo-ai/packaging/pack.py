"""Stage the original official Electron x64 zip and generate an unsigned IPA from the matching unsigned 2.1.0 shell. Requires Python 3.10+."""
import hashlib, json, plistlib, shutil, struct, sys, zipfile
from pathlib import Path
from copy import copy
here=Path(__file__).resolve().parent
root=here.parent
stage=Path.cwd()
app=root/'app'
runtime=stage/'runtime'
if stage==here or runtime.exists(): raise SystemExit('Run in a fresh empty output directory')
def verified(fname,expected):
    checksum=hashlib.sha256(Path(fname).read_bytes()).hexdigest()
    if checksum!=expected:raise ValueError(f'Unexpected archive {fname}')
    return zipfile.ZipFile(fname)
def version_info():
    """The name that Windows shows for the program, for example in Task Manager."""
    def block(key,value=b'',kind=1,length=None,children=()):
        out=key.encode('utf-16le')+b'\0\0';out+=b'\0'*(-(6+len(out))%4)+value
        for c in children:out+=b'\0'*(-(6+len(out))%4)+c
        return struct.pack('<HHH',6+len(out),len(value) if length is None else length,kind)+out
    text=lambda k,v:block(k,(v+'\0').encode('utf-16le'),1,len(v)+1)
    fixed=struct.pack('<13I',0xFEEF04BD,0x10000,3<<16|2,0,3<<16|2,0,0x3f,0,0x40004,1,0,0,0)
    names=[text(k,v) for k,v in {'CompanyName':'Xeroyo','FileDescription':'Xeroyo AI','FileVersion':'3.2.0','InternalName':'Xeroyo AI','LegalCopyright':'Xeroyo. Contains Electron, Copyright (C) GitHub, Inc.','ProductName':'Xeroyo AI','ProductVersion':'3.2.0'}.items()]
    return block('VS_VERSION_INFO',fixed,0,None,[block('StringFileInfo',children=[block('040904b0',children=names)]),block('VarFileInfo',children=[block('Translation',struct.pack('<HH',0x409,1200),0)])])
def brand(exe,ico):
    """Puts our icon and name into the program, in the room that Electron's own icon and name take up there."""
    data=bytearray(exe.read_bytes());at=lambda f,o:struct.unpack_from('<'+f,data,o)
    pe,=at('I',60);count,=at('H',pe+6);opt=pe+24;table=opt+at('H',pe+20)[0]
    if at('I',opt+112+32)[0]:raise ValueError('The program is signed')
    parts=[at('8sIIII',table+40*i) for i in range(count)];rva,_=at('II',opt+112+16)
    root,delta=next((q[4]+rva-q[2],q[2]-q[4]) for q in parts if q[2]<=rva<q[2]+q[1])
    found=[]
    def walk(node,path):
        named,ids=at('HH',root+node+12)
        for i in range(named+ids):
            key,to=at('II',root+node+16+8*i)
            if to>>31:walk(to&0x7fffffff,path+[key])
            else:found.append((path+[key],root+to))
    walk(0,[])
    entry={tuple(p[:2]):e for p,e in found};place=lambda e:(at('I',e)[0]-delta,at('I',e+4)[0])
    source=ico.read_bytes();n=struct.unpack_from('<H',source,4)[0]
    slots=sorted(place(entry[3,i+1]) for i in range(n));start,end=slots[0][0],sum(slots[-1])
    group,_=place(entry[14,1])
    if at('H',group+4)[0]!=n or end>group:raise ValueError('Unexpected icons in the program')
    data[start:end]=bytes(end-start);spot=start
    for i in range(n):
        head=struct.unpack_from('<BBBBHHII',source,6+16*i);picture=source[head[7]:head[7]+head[6]]
        if picture[:4]==b'\x89PNG' and picture[25]!=6:raise ValueError('Windows only draws 32-bit icons well')
        if spot+len(picture)>end:raise ValueError('The icon is too large')
        data[spot:spot+len(picture)]=picture
        struct.pack_into('<II',data,entry[3,i+1],spot+delta,len(picture))
        struct.pack_into('<BBBBHHIH',data,group+6+14*i,*head[:7],i+1)
        spot+=(len(picture)+7)&~7
    e=entry[16,1];where,room=place(e);info=version_info()
    if len(info)>room:raise ValueError('The name is too long')
    data[where:where+room]=info+bytes(room-len(info));struct.pack_into('<I',data,e+4,len(info))
    exe.write_bytes(data)
with verified(sys.argv[1],'995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3') as win:
    for part in win.infolist():
        if part.filename!='resources/default_app.asar':win.extract(part,runtime)
(runtime/'electron.exe').rename(runtime/'Xeroyo AI.exe')
brand(runtime/'Xeroyo AI.exe',here/'program.ico')
def lock_fuses(exe):
    """Switch off the ways to start the program as plain Node.js: RunAsNode, NODE_OPTIONS and --inspect (Electron fuses 0, 2 and 3)."""
    data=bytearray(exe.read_bytes());mark=b'dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX'
    at=data.find(mark)+len(mark)
    if at<len(mark) or data.find(mark,at)>=0 or data[at]!=1 or data[at+1]<4:raise SystemExit('Unexpected Electron fuses')
    for fuse in (0,2,3):
        if data[at+2+fuse] in b'01':data[at+2+fuse]=ord('0')
    exe.write_bytes(data)
lock_fuses(runtime/'Xeroyo AI.exe')
# A new file name, because Windows keeps showing the old picture for a name it has seen before.
shutil.copy(here/'xeroyo.ico',runtime/'xeroyo-x.ico')
for f in ['xeroyo.ico','setup-side.bmp','setup-header.bmp']:shutil.copy(here/f,stage)
shutil.copy(here/'setup.nsi',stage)
dest=runtime/'resources/app'
dest.mkdir(parents=True,exist_ok=True)
for name in ['main.js','preload.js','reader.js','search.js','package.json']:shutil.copy(root/'desktop'/name,dest)
shutil.copytree(app,dest/'app',ignore=shutil.ignore_patterns('sw.js'))
with open(stage/'installed-files.nsh','w') as out:
    for f in sorted(runtime.rglob('*'),key=lambda f: -len(f.parts)):
        rel=str(f.relative_to(runtime)).replace('/','\\')
        print(('RMDir' if f.is_dir() else 'Delete')+' "$INSTDIR\\'+rel+'"',file=out)
with verified(sys.argv[2],'e3d546f619e6388a29f89ad808ce82e492e989bb9e82303a38f5a1a9d5e900ae') as outer:
    from io import BytesIO
    base=zipfile.ZipFile(BytesIO(outer.read('Xeroyo-AI-iOS.ipa')))
    assert not any('_CodeSignature/' in n for n in base.namelist())
    prefix='Payload/App.app/'
    output=stage/'Xeroyo-AI-3.2.0-iOS-unsigned.ipa'
    with zipfile.ZipFile(output,'w',compression=zipfile.ZIP_DEFLATED) as out:
        for original in base.infolist():
            name=original.filename
            if name.startswith(prefix+'public/') and not name.endswith(('/cordova.js','/cordova_plugins.js')):continue
            # iPhone prefers the icon and launch picture compiled into Assets.car, and those are the old robot.
            # Without that file, and without CFBundleIconName, it uses the loose pictures added below.
            if name in [prefix+n for n in ('Assets.car','AppIcon60x60@2x.png','AppIcon76x76@2x~ipad.png')]:continue
            data=base.read(name)
            if name==prefix+'Info.plist':
                meta=plistlib.loads(data)
                assert meta['CFBundleIdentifier']=='ai.xeroyo.app'
                meta.update(CFBundleShortVersionString='3.2.0',CFBundleVersion='320',
                    NSMicrophoneUsageDescription='Xeroyo uses the microphone while you use the mic button, a voice call or record a meeting.',
                    NSSpeechRecognitionUsageDescription='Xeroyo turns your voice into text when you use the mic button or a voice call.')
                phone=['XeroyoIcon20x20','XeroyoIcon29x29','XeroyoIcon40x40','XeroyoIcon60x60']
                meta['CFBundleIcons']={'CFBundlePrimaryIcon':{'CFBundleIconFiles':phone,'UIPrerenderedIcon':False}}
                meta['CFBundleIcons~ipad']={'CFBundlePrimaryIcon':{'CFBundleIconFiles':phone+['XeroyoIcon76x76','XeroyoIcon83.5x83.5'],'UIPrerenderedIcon':False}}
                # The light theme and "same as this device" need the real setting of the phone.
                meta.pop('UIUserInterfaceStyle',None);meta['UIViewControllerBasedStatusBarAppearance']=True
                data=plistlib.dumps(meta,fmt=plistlib.FMT_BINARY)
            elif name==prefix+'capacitor.config.json':
                cfg=json.loads(data)
                cfg['backgroundColor']=cfg['ios']['backgroundColor']='#0f1315'
                cfg.setdefault('plugins',{})['SystemBars']={'style':'DARK'}
                data=json.dumps(cfg).encode()
            out.writestr(copy(original),data)
        pictures=[(prefix+f.name,f) for f in sorted([*here.glob('XeroyoIcon*.png'),here/'Splash@2x.png'])]
        web=[(prefix+'public/'+f.relative_to(dest/'app').as_posix(),f) for f in sorted((dest/'app').rglob('*')) if f.is_file()]
        for name,f in pictures+web:
            entry=zipfile.ZipInfo(name,(2026,12,23,0,0,0))
            entry.external_attr=0o100644 << 16
            entry.create_system=3
            out.writestr(entry,f.read_bytes(),compress_type=zipfile.ZIP_DEFLATED)
    with zipfile.ZipFile(output) as ipa:
        assert not ipa.testzip()
        assert len(ipa.namelist())==len(set(ipa.namelist()))
        assert ipa.read(prefix+'App')==base.read(prefix+'App')
        assert ipa.getinfo(prefix+'App').external_attr==base.getinfo(prefix+'App').external_attr
        for f in sorted((dest/'app').rglob('*')):
            if f.is_file(): assert ipa.read(prefix+'public/'+f.relative_to(dest/'app').as_posix())==f.read_bytes()
        names=set(ipa.namelist());icons=plistlib.loads(ipa.read(prefix+'Info.plist'))
        assert prefix+'Assets.car' not in names and 'CFBundleIconName' not in str(icons)
        for key in ('CFBundleIcons','CFBundleIcons~ipad'):
            for icon in icons[key]['CFBundlePrimaryIcon']['CFBundleIconFiles']:assert any(n.startswith(prefix+icon+'@') for n in names),icon
        print('iOS ZIP integrity, native executable, permissions, version and platform file parity checked.')
