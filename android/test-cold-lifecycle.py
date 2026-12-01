#!/usr/bin/env python3
"""Host lifecycle guard test (JVM API doubles, not native ANR proof)."""
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess,sys
base=Path(__file__).resolve().parent
source=Path(sys.argv[1]).read_text() if len(sys.argv)>1 else (base/'src/io/neonguandan/game/MainActivity.java').read_text()
start=source.index('private void dispatchLifecycle(boolean active, ValueCallback<String> callback)')
i=source.index('{',start);j=i+1;depth=1
while depth:
 if source[j]=='{':depth+=1
 if source[j]=='}':depth-=1
 j+=1
method=source[start:j]
assert 'if (resumed && hasWindowFocus()) makeImmersive();' in source
assert 'if (focused && webReady)' in source
harness=r'''
public class ColdLifecycleTest {
 static class SystemClock {static long elapsedRealtime(){return 0;}}
 void startupTrace(String phase,long startMs){}
 interface ValueCallback<T>{void onReceiveValue(T v);}
 static class WebView {
  int calls; String last;
  void evaluateJavascript(String js,ValueCallback<String> c){calls++;last=js;if(c!=null)c.onReceiveValue("ok");}
 }
 WebView web=new WebView();
 boolean webReady;
 METHOD
 public static void main(String[] a){
  ColdLifecycleTest h=new ColdLifecycleTest();int[] callbacks={0};
  h.dispatchLifecycle(true,null);h.dispatchLifecycle(false,v->callbacks[0]++);
  if(h.web.calls!=0||callbacks[0]!=1)throw new AssertionError("pre-ready renderer IPC or dropped pause callback");
  h.webReady=true;h.dispatchLifecycle(true,v->callbacks[0]++);
  if(h.web.calls!=1||callbacks[0]!=2||!h.web.last.contains("guandan-resume"))throw new AssertionError("ready lifecycle not emitted");
  h.web=null;h.dispatchLifecycle(false,null);
  System.out.println("PASS: pre-ready focus/pause, ready reconcile, destroyed-web lifecycle guards");
 }
}
'''.replace('METHOD',method)
with TemporaryDirectory() as t:
 p=Path(t)/'ColdLifecycleTest.java';p.write_text(harness)
 subprocess.run(['java','com.sun.tools.javac.Main','-d',t,str(p)],check=True)
 subprocess.run(['java','-cp',t,'ColdLifecycleTest'],check=True)
