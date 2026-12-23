"""Stage the original official Electron x64 zip and generate an unsigned IPA from the matching unsigned 2.1.0 shell. Requires Python 3.10+."""
import hashlib, json, plistlib, shutil, sys, zipfile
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
with verified(sys.argv[1],'995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3') as win:
    for part in win.infolist():
        if part.filename!='resources/default_app.asar':win.extract(part,runtime)
(runtime/'electron.exe').rename(runtime/'Xeroyo AI.exe')
def lock_fuses(exe):
    """Switch off the ways to start the program as plain Node.js: RunAsNode, NODE_OPTIONS and --inspect (Electron fuses 0, 2 and 3)."""
    data=bytearray(exe.read_bytes());mark=b'dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX'
    at=data.find(mark)+len(mark)
    if at<len(mark) or data.find(mark,at)>=0 or data[at]!=1 or data[at+1]<4:raise SystemExit('Unexpected Electron fuses')
    for fuse in (0,2,3):
        if data[at+2+fuse] in b'01':data[at+2+fuse]=ord('0')
    exe.write_bytes(data)
lock_fuses(runtime/'Xeroyo AI.exe')
shutil.copy(here/'xeroyo.ico',runtime)
shutil.copy(here/'xeroyo.ico',stage)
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
            data=base.read(name)
            if name in (prefix+'AppIcon60x60@2x.png',prefix+'AppIcon76x76@2x~ipad.png'):
                data=(here/Path(name).name).read_bytes()
            if name==prefix+'Info.plist':
                meta=plistlib.loads(data)
                assert meta['CFBundleIdentifier']=='ai.xeroyo.app'
                meta.update(CFBundleShortVersionString='3.2.0',CFBundleVersion='320',
                    NSMicrophoneUsageDescription='Xeroyo uses the microphone while you use the mic button or a voice call.',
                    NSSpeechRecognitionUsageDescription='Xeroyo turns your voice into text when you use the mic button or a voice call.')
                data=plistlib.dumps(meta,fmt=plistlib.FMT_BINARY)
            elif name==prefix+'capacitor.config.json':
                cfg=json.loads(data)
                cfg['backgroundColor']=cfg['ios']['backgroundColor']='#0f1315'
                data=json.dumps(cfg).encode()
            out.writestr(copy(original),data)
        for f in sorted((dest/'app').rglob('*')):
            if not f.is_file():continue
            entry=zipfile.ZipInfo(prefix+'public/'+f.relative_to(dest/'app').as_posix(),(2026,12,23,0,0,0))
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
        print('iOS ZIP integrity, native executable, permissions, version and platform file parity checked.')
