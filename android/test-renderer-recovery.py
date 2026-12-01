#!/usr/bin/env python3
"""JVM test of the host's actual recovery method with minimal Android API test doubles."""
from pathlib import Path
from tempfile import TemporaryDirectory
import os,re,subprocess,sys
base=Path(__file__).resolve().parent
source=Path(sys.argv[1]).read_text() if len(sys.argv)>1 else (base/'src/io/neonguandan/game/MainActivity.java').read_text()
def method(signature):
 start=source.index(signature);i=source.index('{',start);depth=1;j=i+1
 while depth:
  if source[j]=='{':depth+=1
  if source[j]=='}':depth-=1
  j+=1
 return source[start:j]
assert 'android.webkit.RenderProcessGoneDetail' in source,'Android renderer exit callback missing'
callback=method('public boolean onRenderProcessGone(')
assert 'handleRendererLoss(view)' in callback,'Actual callback must delegate to tested cleanup'
cleanup=method('private boolean handleRendererLoss(')
assert 'if (view != web || !HOME.equals(url)) return;' in method('public void onPageFinished('),'Stale page-finished callbacks must not mark recovered WebView ready'
harness=r'''
public class RendererRecoveryTest {
 static class WebView {
  boolean destroyed; Container container;
  WebView(Container c){container=c;c.active=this;}
  void destroy(){if(container.active==this)throw new AssertionError("remove dead WebView before destroy");if(destroyed)throw new AssertionError("double destruction");destroyed=true;}
 }
 static class Container {
  WebView active;
  void removeView(WebView w){if(active!=w)throw new AssertionError("wrong WebView removed");active=null;}
 }
 static class Dialog {
  boolean dismissed, listener=true;
  void setOnDismissListener(Object x){listener=false;}
  void dismiss(){if(listener)throw new AssertionError("stale callback could resume dead renderer");dismissed=true;}
 }
 WebView web;
 Container container=new Container();
 Dialog exitDialog;
 int lifecycleGeneration=7, recoveryCount;
 boolean webReady=true;
 int visualResets;
 void resetVisualFrame(){visualResets++;}
 void showRendererRecovery(){if(web!=null||container.active!=null||webReady)throw new AssertionError("stale renderer survived");recoveryCount++;}
 METHOD
 public static void main(String[] args){
  RendererRecoveryTest h=new RendererRecoveryTest();
  WebView first=new WebView(h.container);h.web=first;Dialog dialog=new Dialog();h.exitDialog=dialog;
  if(!h.handleRendererLoss(first)||!first.destroyed||!dialog.dismissed||h.exitDialog!=null||h.lifecycleGeneration!=8||h.recoveryCount!=1||h.visualResets!=1)throw new AssertionError("first loss not fully recovered");
  WebView second=new WebView(h.container);h.web=second;h.webReady=true;
  if(!h.handleRendererLoss(first)||h.web!=second||second.destroyed||!h.webReady||h.lifecycleGeneration!=8||h.recoveryCount!=1||h.visualResets!=1)throw new AssertionError("stale renderer invalidated its replacement");
  if(!h.handleRendererLoss(second)||!second.destroyed||h.lifecycleGeneration!=9||h.recoveryCount!=2||h.visualResets!=2)throw new AssertionError("second renderer loss not independently recoverable");
  System.out.println("PASS: three actual host recovery transitions using JVM test doubles");
 }
}
'''.replace('METHOD',cleanup)
with TemporaryDirectory(prefix='guandan-renderer-recovery-') as tmp:
 path=Path(tmp)/'RendererRecoveryTest.java';path.write_text(harness)
 subprocess.run(['java','com.sun.tools.javac.Main','-d',tmp,str(path)],check=True)
 subprocess.run(['java','-cp',tmp,'RendererRecoveryTest'],check=True)
print('NOTE: Android native renderer process death itself still requires emulator/device execution.')
