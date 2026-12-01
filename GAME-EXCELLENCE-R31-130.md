# 星曜掼蛋 · 百轮商业品质精进

本阶段以 4.0 `7385aa68eebc992d9e570995df4d862865f06c6f` 为基线，累计第31–130轮。优先完成可独立交付的50轮（R31–80）再以实际集成结果选择第二批50轮。沿用 [商业品质标准](GAME-COMMERCIAL-QUALITY.md) 与此前 [第21–30轮](GAME-EXCELLENCE-R21-30.md)。每轮是独立实质改善与证据，候选未获 CI 成功不得计入通过数，不为凑数量改细枝末节。六个领域并行，按实际准备就绪集成，轮次编号表示任务，不强制提交顺序。Android 真机、官方模拟器、Chromium 是三种不同验证层级。

## R71 — 首先解除官方 Android 模拟器验收阻塞（候选）
4.0 的真实 CI 产物记录 `emulator: command not found`，不是硬件测试通过。原脚本在 SDK 安装 emulator 之前执行加速检查，导致假性 NOT_RUN。先安装并核对官方 emulator/platform-tools，再探测加速；仅成功探测后安装大型系统镜像；缺工具与硬件不可用严格区分。新增隔离的模拟 SDK 4 个红绿回归（正常/安装失败/无二进制/无加速），均实际通过。真实模拟器结果以本轮 CI 证据为准，不将 fixture 当成设备测试。

## R72 — 原生设备证据与预检查严格化（候选）
原脚本对非 QEMU 序列号或已存在包抛错后，异常收集仍会向被拒设备发出截图及日志命令。修复为仅在 QEMU 及全新安装目标检查成功后允许收集；增加预期APK SHA、精确应用包UI选择器、每步截图尺寸、SHA、点击边界、XML证据。四个隔离 fake-ADB 预检回归通过，未实际访问实体设备。最终发布将使用准确 digest 和独立身份。

## R31 — 精印大牌（候选）
大牌选择器呈现准确2–10花色点数、反向角标及A/JQK/大小王独立牌章，普通手牌不增加DOM。无新增资源或网络依赖；三种真实浏览器视口逐张验证27张实体牌、准确点数及花色、装饰不可拦截点击、44px目标与选择回传。集成版156 Node及三屏专项均实际通过。截图由 CI 保存。

## R47 — 验证已完成贡还的实体归属与存档一致性（候选）
原旧校验只查看ID与抗贡旗标，无法发现伪造归属。由当前未出牌与公开历史精确还原四家起始实体，逆换并重放合法贡还，重算抗贡、牌权、收发方；仅存档校验，不给AI暗牌。三项新增红绿回归，480贡还状态与三个完整真实流程每步保存验证；集成159 Node通过。

## R48 — use public tribute ownership in fair endgame proof（候选）
锁定公开贡还推导未出实体归属及各家未知空位，冲突拒绝证明，不读取暗牌。45局实际贡还逐步验证无反例；新增四个红绿回归。 集成：ℹ tests 163；ℹ pass 163；ℹ fail 0。

## R49 — prune impossible same-rank classifications（候选）
剪枝不可能同点和三带二实牌结构，3600组实体选择的完整声明（含百搭映射/顺序）深度全等。九组交错本地基准整批中位94.52→33.67ms，非真机。 集成：ℹ tests 165；ℹ pass 165；ℹ fail 0。

## R50 — compute exact minimum legal groups for small hands（候选）
十张及以下实体分组精确最少组数，独立BFS60手全等，320手盲测28手获改善，累计省32组。大于10张保留估算；用户界面区别最少/约，非必胜或实际出牌顺序。 集成：ℹ tests 168；ℹ pass 168；ℹ fail 0。

## R32 — 晨光竹院与灯巷双场景（候选）
原创离线竹院 WebP 125684B，1119×630，SHA256 fe0fcbb44b38f673862213f8b114f39bc77067e897f152119a815cf27ee83aba。真实三屏主题切换、离线图片、保持局面与精确恢复全部通过，原图路由未拓宽：41导航及219准确资源白名单；19+14合成包检查通过。两主题独立可保存，不增加权限或联网。主题41项对比度由美术专项通过。

### R71 — 实际 CI 根因纠正（仍待真实验证）
CI 46664170823 的 Android 构建/Chromium通过，SDK实际安装与加速成功，原生失败。已下载 digest-verified 证据 ZIP sha256 cbd628dd28fa0cde858131521bb6938649145bd0b24d2b3c88bd1dcf0e56ca91：日志 `ERROR | Unknown AVD name [guandan_ci]`，HOME 中缺少 ini。显式隔离 ANDROID_AVD_HOME 与 avdmanager --path，启动前严格核对发现列表，启动ADB前后检查进程存活，输出真实日志；不放宽原测试、不延长超时。四个新mock AVD home故障回归及四个旧SDK回归通过；本轮修订CI才可判断实际启动。

## R33 — make exact saved-game resume first-class（候选）
真实存档时恢复入席为首要操作；三屏触控出牌、回大厅准确个人余张与刷新恢复。 集成：ℹ tests 169；ℹ pass 169；ℹ fail 0；CI真实入口测试已加入。

## R34 — show team turn and finished-seat status（候选）
团队身份、行动中与头游至末游真实标记，三屏及八窗口牌桌压力；无动画偏好得到尊重。 集成：ℹ tests 169；ℹ pass 169；ℹ fail 0；CI真实入口测试已加入。

## R35 — differentiate actual win and loss settlement（候选）
六个真实胜负终局触控验收，展示金币式奖励之外的真实队伍和名次（无付费），双下同名同色。 集成：ℹ tests 169；ℹ pass 169；ℹ fail 0；CI真实入口测试已加入。

## R36 — organize settings into accessible sections（候选）
三个设置分区直达44px、横屏两列，真实三屏键盘音量和设置恢复，39项对比检验。 集成：ℹ tests 169；ℹ pass 169；ℹ fail 0；CI真实入口测试已加入。

## R37 — visualize public card count and physical replay chips（候选）
公开牌数每点8格/王2格，与实际未见计数一致；手牌拆法和公开牌谱实体牌chips，真实三屏核对。 集成：ℹ tests 169；ℹ pass 169；ℹ fail 0；CI真实入口测试已加入。

## R38 — add persistent independent high-contrast palette（候选）
真实像素39项全达标，正常最低5.30/平均8.857，高对比灯巷5.36/10.731、竹院5.36/10.315；三屏真实切换、七窗口三排序、八窗牌面压力。 集成：ℹ tests 169；ℹ pass 169；ℹ fail 0；CI真实入口专项已加入。

### R72 — 实际 Android 安装后首次全屏教学处理（候选修订）
真实CI 46665920336 已启动 Android35 官方模拟器、安装APK（14:20:37），随后原生UI首次全屏系统教学拦住入口。证据 ZIP sha256 31275141f9624fcad7de78571d16157371b2b21a8fd231a79d844b23d99ced8e，XML与截图确认 android 包精确 immersive_cling_title/description/ok，非权限提示、无应用崩溃。仅隔离模拟器首次启动严格匹配三个资源/文本及可点击边界，记录前后证据再继续实际验收；九个负面匹配回归，以及新旧续局文案精确匹配。未声称完整原生体验通过。

## R39 — cancel stale AI ownership callbacks（候选）
过期已出队AI回调旧6/6误出牌→新6/6存档不变；接手、大厅、暂停恢复两尺寸。 集成：ℹ tests 170；ℹ pass 170；ℹ fail 0；CI真实入口专项已加入。

## R40 — offer undo directly in expanded hand（候选）
真实三屏撤销逐次选择及清空，状态和键盘无误。 集成：ℹ tests 171；ℹ pass 171；ℹ fail 0；CI真实入口专项已加入。

## R41 — offer opt-in exact rank group selection（候选）
真实三屏同点补齐/取消，仅显式同点选择不推断百搭不代打，Undo可恢复。 集成：ℹ tests 172；ℹ pass 172；ℹ fail 0；CI真实入口专项已加入。

## R42 — restore nested modal focus（候选）
真实键盘初开、三层嵌套dialog焦点0/9→9/9，Esc仍返回原按钮。 集成：ℹ tests 172；ℹ pass 172；ℹ fail 0；CI真实入口专项已加入。

## R43 — explain shape versus strength mismatch（候选）
真实完整种子手牌两尺寸：区分形状、火力与牌小，等待轮次不误着色。 集成：ℹ tests 173；ℹ pass 173；ℹ fail 0；CI真实入口专项已加入。

## R44 — avoid repeated identical selection classification（候选）
两尺寸每次逐张选分类调用4→1；24真实种子逾3000默认分类精确等同。 集成：ℹ tests 174；ℹ pass 174；ℹ fail 0；CI真实入口专项已加入。

## R45 — preserve selected cards and declaration return viewport（候选）
三窗口初始选中牌可见，取消或确认声明后精确恢复滚动锚点与焦点。 集成：ℹ tests 174；ℹ pass 174；ℹ fail 0；CI真实入口专项已加入。

## R46 — 主动展示建议与隐去选择（候选）
三种紧凑窗口 Hint 目标旧0/3可见→3/3，手动滚开选择仍在，动态查看已选；组合测发现旧测试桩不尊重querySelectorAll选择器，把无dataset的动画行误交数据牌查询，改真实选择器行为，保留原动画断言。集成全量绿，CI专项加入。

## R51 — 提示去重与精确拆牌说明（候选）
180局开手88,507→82,302可见提示（去6205重复，175/180局受益），只去同花色点数实体副本同一声明，实际合法牌不动。点击单3→对3→单4而非第二张同样3，组牌下限不冒充最佳出牌顺序；整合177 Node pass。

## R52 — 轻松档真实区别且座位公平（候选）
拒绝原候选全局moveNumber奇偶因四席轮转导致分层6–95%策略暴露偏差（聚合会掩盖）。改为各自公开历史动作序号，分层约45–56%；600配对标准793:407新轻松，独立500对673:327，预设60–75%门槛通过；保留搭档让牌/一手完牌/合法性及盲牌公平，标准困难不改。非真人胜率承诺，实际分层回归保留。整合本轮Node通过。

### R71/R72 — 真实原生启动系统就绪及 CI 依赖故障纠正（不另计轮）
CI 46666833334正确安装APK且识别首次系统全屏引导，随后Android Quickstep launcher ANR遮挡，截图证明游戏大厅已渲染。证据ZIP sha256 c858c757b98a8345cded992cc59101496e5aa006bae890d7bf80ae9baebc1d49；不是跳过ANR。加入6×3秒连续健康HOME/boot/package-manager probes、适当2核3072MiB配置，失败记录真实系统ANR。浏览器依赖Ubuntu apt超时，加入有界重试及真实Chromium打开/中日韩字体探测，只有真实通过才继续；保留原全部测试。3+4个模拟回归，旧AVD/SDK回归通过。等待真实CI。

## R53 — explain public opponent whole-hand finish threats（候选）
公开记牌及精确剩牌数，区分能反压与能一手走完；搭档领先时仅提示过牌后仍有机会响应的对手，末家过牌收墩不误报。55独立穷举及暗牌Proxy。 集成：ℹ tests 185；ℹ pass 185；ℹ fail 0。

## R54 — recommend only provably safe partnership overcalls（候选）
公开信息证明无人反压且自己余牌一组，实际建议→三家合法不出→本人走完，300自然局2228位置、5严格保障和48风险提示无真实反例。自动困难候选1505:1495不达p<.05且贡还仅501:499，撤回策略、留真人教练。 集成：ℹ tests 186；ℹ pass 186；ℹ fail 0。

## R55 — show live legal school selection feedback（候选）
课堂实时合法预览，真实引擎校验，不代为提交；横竖实际教学触控。 集成：ℹ tests 187；ℹ pass 187；ℹ fail 0。

## R56 — generate deterministic independent rules lab variants（候选）
四种规则实验室变种；完整生成1248索引、212种可见组合及29952子集恰一解，两副牌合法。 集成：ℹ tests 188；ℹ pass 188；ℹ fail 0。

## R57 — introduce tested tactical endgames（候选）
两个新增真实残局，累计五局标准AI各有胜负可验证分支，实际训练不影响正式局。 集成：ℹ tests 189；ℹ pass 189；ℹ fail 0。

## R58 — persist each tactical checkpoint independently（候选）
五种残局独立持久恢复，兼容旧存档，不影响正式牌局。 集成：ℹ tests 190；ℹ pass 190；ℹ fail 0。

## R59 — require explicit wildcard interpretation in tactics（候选）
残局多声明选择，保留真实合法牌型，不自动出牌。 集成：ℹ tests 191；ℹ pass 191；ℹ fail 0。

## R60 — enable real previous-decision tactical replay（候选）
真引擎回退上一决策，公开后果及非胜负反馈，恢复状态精确。 集成：ℹ tests 192；ℹ pass 192；ℹ fail 0。

## R61 — add continuous public replay and own-action navigation（候选）
公开回放连续播放/本人动作导航，拖动停止、焦点恢复，未揭示暗牌不进回放。 集成：ℹ tests 193；ℹ pass 193；ℹ fail 0。

## R62 — turn public replay evidence into targeted learning（候选）
公开真实行动跳转相应练习，组合教学原因按正确形状/火力/压不过分类，真实10条横竖入口通过。 集成：ℹ tests 194；ℹ pass 194；ℹ fail 0。

### R40 — 实测 CI 混合触控/键盘纠正（不重复计轮）
CI 46668302989及真实本地复现，Undo触摸后Space keydown/up实际命中未禁用焦点按钮，但浏览器未派发click；不是异步历史误差。局部显式Space键按下/释放激活，blur/pointer/disabled/disconnected取消，禁止重复键双触发，Enter仍原生。旧同用例真实红，新45/45次完整旅程绿并保留原断言、存档字节不变。集成Node通过。

## R63 — add isolated audio audition controls（候选）
实际两种声音都关时试听、替换、关闭，不更改保存，不启动自动音乐。 集成：ℹ tests 196；ℹ pass 196；ℹ fail 0。独立原生音频/PCM实测，不声称真机音质。

## R64 — serialize asynchronous audio unlock and pause ownership（候选）
真实竞态防止旧异步唤醒抢新上下文，静音默认保持。 集成：ℹ tests 198；ℹ pass 198；ℹ fail 0。独立原生音频/PCM实测，不声称真机音质。

## R65 — distinguish ordinary and special combination sound cues（候选）
同花顺/王炸独立原创语汇，实际PCM峰值不同，反馈真实牌型。 集成：ℹ tests 199；ℹ pass 199；ℹ fail 0。独立原生音频/PCM实测，不声称真机音质。

## R66 — add dedicated settlement music ownership（候选）
音乐-only结算过渡、新开局不重播旧结果。 集成：ℹ tests 201；ℹ pass 201；ℹ fail 0。独立原生音频/PCM实测，不声称真机音质。

## R67 — synchronize touch selection and turn feedback（候选）
选/取消/批量划选与轮到你实际反馈，批量源≤6，不延迟出牌。 集成：ℹ tests 202；ℹ pass 202；ℹ fail 0。独立原生音频/PCM实测，不声称真机音质。

## R68 — wake music scheduler on audio deadlines（候选）
40s实测256次唤醒，完整16小节；静音不建Context；非真机电池推断。 集成：ℹ tests 203；ℹ pass 203；ℹ fail 0。独立原生音频/PCM实测，不声称真机音质。

## R69 — protect device route-loss recovery（候选）
Android device route loss事件持久静音，显式恢复才播放，不新增权限。 集成：ℹ tests 204；ℹ pass 204；ℹ fail 0。独立原生音频/PCM实测，不声称真机音质。

## R70 — add quiet-table mode and safe local audio state（候选）
专注牌桌模式普通对手声零PCM；原始音频坏WAV有准确反馈，新WAV真实播放不创建多余synth，浏览器本地源仅web非APK。 集成：ℹ tests 208；ℹ pass 208；ℹ fail 0。独立原生音频/PCM实测，不声称真机音质。

### Native actual play and launch correction (no extra round)
CI 46668302989 verified real Android35 APK install/offline lobby/27 actual pack-distinct cards/touch hint and play/real landscape; persisted lobby displayed actual played6 remaining21 after process restart. Evidence ZIP ceaf86ca799706b1028ccdff098256bdaa1b1a5588647743fa1c56493aeb0cc9. Strict resume parser now checks sum=27 and exact pack-distinct card identities after actual relaunch, not obsolete 张 suffix. A startup own-app FocusEvent ANR was observed; final PASS requires zero own-app ANR. Defer immersive and evaluateJavascript until WebView page-ready to avoid early contention, preserve pause callback. Actual fixture and JVM lifecycle regression passed; next native run must independently confirm success.

## R73 — validate exact physical deck on checkpoint recovery（候选）
真实两屏8项损坏牌局旧接受→新拒绝且不覆盖原记录，验证108张实体、合法ID及rank/suit/pack。保留真实完整历史的旧档。 集成：ℹ tests 208；ℹ pass 208；ℹ fail 0；专项浏览器入口新增CI。

## R74 — replay and verify saved public checkpoint history（候选）
两屏16项历史/回合/牌权/牌型/结算伪造旧接受→新拒绝，重建四家初始27张并用实际引擎重放，兼容合法旧记录。 集成：ℹ tests 208；ℹ pass 208；ℹ fail 0；专项浏览器入口新增CI。

## R75 — scope storage warnings to actual recovery and durable writes（候选）
真实两窗坏局→新开正确清原警告、设置警告独立，兼容镜像失败不得误报主记录未存，真实结算精确一次。 集成：ℹ tests 208；ℹ pass 208；ℹ fail 0；专项浏览器入口新增CI。

## R76 — ignore stale native dialog-close event after rapid reopen（候选）
真实三窗原生close事件重开后污染新picker，保持真正打开状态，不让旧事件取消新设置试听。 集成：ℹ tests 208；ℹ pass 208；ℹ fail 0；专项浏览器入口新增CI。

## R77 — preserve full table in ultra-small split windows（候选）
240×320/280×280/400×220/600×240，滚动后真实触控/键盘可见，展开牌操作不意外出牌。 集成：ℹ tests 208；ℹ pass 208；ℹ fail 0；专项浏览器入口新增CI。

## R78 — 5.0 independent release evidence (candidate)
新身份 io.neonguandan.heritagepreview, 5.0.0-heritage-preview/code81；Android8+，不覆盖4.0或其他旧版，不添加权限。全量编译条目及整个 detached bundle-index校验每个证据SHA/size，49项synthetic verifier回归（含旧证书、竹院、截断或篡改sidecar）。CI build输出分别pin APK/index/certificate，原生job下载后独立核对，不能自己从未验证包声明信任；原生runner继续保留真实readiness与ANR严格 gate。待SDK实际CI。

## R79 — Complete-round cross-module acceptance gate (candidate)
真实Chromium 4×CPU两局完整真人混合触控/键盘（104步22次人工操作）及托管（80步），正常650ms AI计时，不加速虚拟时间，逐手实际引擎复演、108张守恒、暂停/旋转/恢复/重载、真实公开回放无隐藏牌、只结算一次、零pageerror。隔离整合预验收全部通过；该门加入正式CI，允许完整套件20min而非降低测试。相同设备顺序4×CPU A/B八样本触牌p50 112→113ms，提示139→137、发牌367→334；p95提示285→179、恢复448→312，展开尾部184→301值得继续关注，统计样本小，非实体手机性能。Root最终源208 Node通过，实际完整复测104+80动作、22明确真人操作、0异常，两局精确结算及牌组守恒均通过；冷启动400/368ms、发牌400/275ms、展开195/254ms，非手机实测。

## R80 — Heritage release candidate: require real emulator evidence (pending CI)
真实 readiness run46671152149 证据ZIP SHA26a4692cbf25866e84f9f84487d177730a4dba5fb7b155b37ce21afe804a9f0d：系统首次HOME解析为com.android.sdksetup/.DefaultActivity，随后却切换实际Quickstep，旧门一直等错误初始应用；改每轮实时解析正常化完整组件，拒绝setup/resolver/SystemUI，HOME变化重置6连续健康探测，严格实际前台和恢复组件及PM匹配，保留真实fixture与7项回归。最终CI强制实际PASS及独立APK pin、完整顺序检查、六张实机模拟器PNG哈希与真实纵横尺寸、恢复实体牌身份计数、无应用ANR；NOT_RUN不能算绿色发布。物理手机未测。5.0签名构建及下载复核通过后才交付。

### R80 actual Android evidence and unresolved startup ANR (not another iteration)
Final candidate CI 46672475311 dynamic exact HOME readiness PASS, actual SDK signed release + independently pinned artifact verified, all six actual native gameplay checks PASS inc process-stop restored exact pack-distinct hand. A startup FocusEvent(hasFocus=false) app ANR at 14:55:21 UTC triggers strict FAIL (not hidden), so candidate not accepted as final. Actual artifact 15502225810. Prior screenshots prove initial tutorial overlays blank first visual frame even with page-finished, but no stack captured; do not speculate a cause. Add diagnostic-only actual monotonic native lifecycle milestones, bounded provider/logcat/host resources/lastanr-traces. Existing zero-ANR and exact gameplay gates unchanged; next run must establish cause and real acceptance.

### Actual ANR root cause and targeted CI graphics correction (no extra iteration)
Diagnostic CI 46673357915 artifact15502896350 verified ZIP SHA4af4eb3936245b9b342be4db043501a4e62af6a8a8df2d5a12907153996b674c. Main UI thread blocked in HardwareRenderer.nSyncAndDrawFrame / DrawFrameTask, RenderThread waiting WebView APK, Chrome_InProcGpuThread running in qemu_pipe_read/glGetUniformLocation_enc. WebView constructor637ms/loadUrl73ms/init and focus callbacks≤1ms; actual GPU render stalled ~15s, Choreographer898 skipped frames. Guest full1080×2400, host4CPU/16GB, guest2cores/3072MiB. Android Emulator37.3.10, deprecated swiftshader_indirect; official https://developer.android.com/studio/run/emulator-acceleration documents supported swangle SwiftShader ANGLE alternate GLES path. Change only emulator backend to swangle, preserve KVM/app hardware acceleration/source, resolution, strict zero-ANR and exact gameplay. Record actual backend and display config even on pass; no claim of physical hardware or product-code fix. Actual CI still required.

## R81 — fix short-screen settlement control visibility; eight actual win/loss paths (candidate)
Actual ordered integrated source: ℹ tests 208; ℹ pass 208; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R82 — keep actual tactical decisions and cards first-screen accessible; 5 cases × 3 viewports (candidate)
Actual ordered integrated source: ℹ tests 208; ℹ pass 208; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R83 — make replay transport stable and scroll evidence independently (candidate)
Actual ordered integrated source: ℹ tests 208; ℹ pass 208; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R84 — fit fresh and saved lobby primary actions; 12 actual state captures (candidate)
Actual ordered integrated source: ℹ tests 208; ℹ pass 208; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R85 — chapter-aware learning catalog with accessible route links (candidate)
Actual ordered integrated source: ℹ tests 208; ℹ pass 208; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R86 — visible 15-rank public count and legal plan workspace (candidate)
Actual ordered integrated source: ℹ tests 208; ℹ pass 208; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R87 — usable settings tabs without weakening prior user-entry tests (candidate)
Actual ordered integrated source: ℹ tests 208; ℹ pass 208; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R88 — engine-verified rule atlas with 15 actual legal examples and five power comparisons (candidate)
Actual ordered integrated source: ℹ tests 208; ℹ pass 208; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R89 — guard paused human input and preserve selection exactly (candidate)
Actual ordered integrated source: ℹ tests 209; ℹ pass 209; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R90 — truthful orientation ownership with cancellation and fallback (candidate)
Actual ordered integrated source: ℹ tests 209; ℹ pass 209; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R91 — restore correct visible keyboard focus across room transitions (candidate)
Actual ordered integrated source: ℹ tests 209; ℹ pass 209; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R92 — focus selected settings section after page navigation (candidate)
Actual ordered integrated source: ℹ tests 209; ℹ pass 209; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R93 — truthful spectator picker and resumed auto-play (candidate)
Actual ordered integrated source: ℹ tests 209; ℹ pass 209; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R94 — return from trick history to original scroll and focus (candidate)
Actual ordered integrated source: ℹ tests 209; ℹ pass 209; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R95 — restore focus after disappearing/disabled group controls (candidate)
Actual ordered integrated source: ℹ tests 209; ℹ pass 209; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R96 — cooperative contextual hints based only on actual public state (candidate)
Actual ordered integrated source: ℹ tests 209; ℹ pass 209; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R97 — preserve groups when returning tribute; paired hard policy 1280:1120 from 2400 actual simulations (candidate)
Actual ordered integrated source: ℹ tests 213; ℹ pass 213; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R98 — human equal-high tribute suggestion preserves straight-flush potential; reject no-benefit auto strategy (candidate)
Actual ordered integrated source: ℹ tests 215; ℹ pass 215; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R99 — public anti-tribute joker ownership constraints without hidden cards (candidate)
Actual ordered integrated source: ℹ tests 220; ℹ pass 220; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R100 — provably avoid immediate opponent finish when leading; discard rejected AI candidate (candidate)
Actual ordered integrated source: ℹ tests 222; ℹ pass 222; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R101 — compare actual legal bomb and ordinary alternative, not blind bomb penalty (candidate)
Actual ordered integrated source: ℹ tests 225; ℹ pass 225; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R102 — hard control-card discipline validated 1652:1348 vs old hard in 3000 games; 909:691 vs normal in 1600 (candidate)
Actual ordered integrated source: ℹ tests 226; ℹ pass 226; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R103 — optional deterministic equal-score play variation, default off and paired noninferiority (candidate)
Actual ordered integrated source: ℹ tests 229; ℹ pass 229; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R104 — cache distinct hint list by actual turn; 180×12 benchmark 1106.89→100.51ms (candidate)
Actual ordered integrated source: ℹ tests 230; ℹ pass 230; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R105 — teach genuine multiple wildcard declarations (candidate)
Actual ordered integrated source: ℹ tests 231; ℹ pass 231; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R106 — four additional rules-lab classes; 10000 deterministic indices and 460000 subset checks in combined assessment (candidate)
Actual ordered integrated source: ℹ tests 232; ℹ pass 232; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R107 — store objective learning evidence, separate kinds of error and help (candidate)
Actual ordered integrated source: ℹ tests 233; ℹ pass 233; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R108 — evidence-driven targeted review, not engagement score (candidate)
Actual ordered integrated source: ℹ tests 234; ℹ pass 234; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R109 — compare two real tactical completion routes (candidate)
Actual ordered integrated source: ℹ tests 235; ℹ pass 235; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R110 — review previous tactical decision with actual public evidence (candidate)
Actual ordered integrated source: ℹ tests 236; ℹ pass 236; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R111 — public replay V2 exact real level, tribute and A result metadata; no hidden cards (candidate)
Actual ordered integrated source: ℹ tests 237; ℹ pass 237; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R112 — turn public actions into verifiable self-review questions (candidate)
Actual ordered integrated source: ℹ tests 239; ℹ pass 239; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R113 — resume actual committed audio action after context suspend (candidate)
Actual ordered integrated source: ℹ tests 239; ℹ pass 239; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R114 — cancel running animations on native pause (candidate)
Actual ordered integrated source: ℹ tests 239; ℹ pass 239; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R115 — cancel obsolete old settlement tail at next round (candidate)
Actual ordered integrated source: ℹ tests 240; ℹ pass 240; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R116 — truthful zero-volume audio state (candidate)
Actual ordered integrated source: ℹ tests 240; ℹ pass 240; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R117 — reconstruct closed audio context without stale promise ownership (candidate)
Actual ordered integrated source: ℹ tests 242; ℹ pass 242; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R118 — honor dynamic system reduced-motion during active animation (candidate)
Actual ordered integrated source: ℹ tests 242; ℹ pass 242; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R119 — avoid opening unused audio hardware in lobby settings (candidate)
Actual ordered integrated source: ℹ tests 242; ℹ pass 242; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R120 — prevent outdated selected-card audio from playing in new UI context (candidate)
Actual ordered integrated source: ℹ tests 242; ℹ pass 242; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R121 — prevent actual stale-tab save rollback and expose reload choice (candidate)
Actual ordered integrated source: ℹ tests 242; ℹ pass 242; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R122 — persistent active-table storage failure and exact retry (candidate)
Actual ordered integrated source: ℹ tests 242; ℹ pass 242; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R123 — recover safely from renderer death without automatic reset; JVM evidence only (candidate)
Actual ordered integrated source: ℹ tests 242; ℹ pass 242; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R124 — real WebView compatibility/version preflight and readable retry fallback (candidate)
Actual ordered integrated source: ℹ tests 242; ℹ pass 242; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R125 — exact synthetic native HTTPS origin route isolation and full real-engine round; browser not physical (candidate)
Actual ordered integrated source: ℹ tests 242; ℹ pass 242; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R126 — require exact source-to-packaged asset proof and explicit deterministic transformations (candidate)
Actual ordered integrated source: ℹ tests 242; ℹ pass 242; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R127 — extend actual native font/recovery/notification shade and exact provider evidence; real CI pending (candidate)
Actual ordered integrated source: ℹ tests 242; ℹ pass 242; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R128 — reject ambiguous terminal settlement marker without duplicate credit (candidate)
Actual ordered integrated source: ℹ tests 242; ℹ pass 242; ℹ fail 0. Independent lane red/green and measured evidence preserved in linked tests/design/engine/audio documents. Native claims require authentic CI.

## R129 — Final actual integrated 4×CPU complete-round quality gate (candidate)
Root exact ordered R81–128 source passed 242 Node after every round, and two real-timed 104+80 action full rounds (22 explicit manual actions), no pageerror; physical tap/stale callback rejected under native pause, exact picker/focus restoration, read-only spectator pause, 44px result and replay rail in 320×480, V2 actual result/remaining count, 108-card conservation/real engine replay and no hidden card leak, atomic settlement. Root local cold 413/383ms, deal303/290ms, picker214/207ms under emulated throttling, not phone. Independent interleaved A/B 8 pairs typical touch183→171ms, hint208→194, picker355→298, resume289→220, deal444→461, cold429→607 (variance; both sides max1.2–1.3s); no stable gameplay latency regression, cold startup monitor. Added mandatory detached extended native evidence gate for 6.0: WebView≥108, actual font 1.3, system notification shade/restore steps and five real screenshot hashes in addition to six previous checks, 2 positive/14 negative synthetic verifier fixtures. Native actual CI still mandatory; no physical-device claim.

## R130 — Masterpiece independent signed release and native acceptance (candidate)
Final package io.neonguandan.masterpiecepreview / 6.0.0-masterpiece-preview / code131 / 星曜掼蛋 匠心集成体验, independently installable (not old-version upgrade); Android 8+ with compatible WebView≥108, no network permission. Actual delivered 5.0 certificate 3fe36721a54bfd62de32d201e6adf62aa237c2554983865fddafd56e19d7fce5 explicitly excluded, as well as all historical production/preview certs. New verifier rejects duplicate JSON keys and verifies exact source→bundle asset bytes plus explicit HTML/CSS transforms, whole APK/compiled entries/index and source provenance; 58 synthetic release regressions and actual prepared-source ZIP mismatch cases passed. Official SDK actual build, detached artifact pin and strict nine real native steps+11 screenshot hashes, font1.3/provider/exact recovery/zero ANR, complete browser suites mandatory for delivery. Not physical-device tested.

### Verified stage1 release and stage2 cumulative real browser compatibility
R80 final actual CI [46674597063](https://github.com/Ashura-ohma/guandan/actions/runs/46674597063) all three jobs success; exact delivered 5.0 signer and source recorded above, actual Android35/WebView124 swangle original1080×2400/2400×1080, offline play and exact26-card restore, no game/system ANR, physical device not verified. The first full combined stage2 browser run passed 42 earlier suites, then exposed the old window test attempting a sort during intentional new native-pause input lock; corrected in R89 with real physical tap and queued callback rejection, preserved original grouped active-trick geometry, resume exact four-step AI recovery and actual enabled sort. The old R79 full-round suite also required explicit actual display-pane navigation following R87 real category redesign; conditional user-visible route preserved all original assertions. After these two test-only compatibility corrections, the window suite and all 31 remaining real Chromium scripts passed, including both R79 and R129 full-timed games, for all 74 configured browser invocations locally. Historical R88 CI exposed the retired settings UI assumption. Final released candidate CI must independently pass all 74, not count a historical failing run as green.

### R130 visual acceptance correction (not an additional iteration)
CI 46681893945 actual SDK signing, 9 native operations, same 26 pack-distinct cards after force-stop/font1.3/shade, no game/system ANR. Root's final visual check refused the swangle lobby screenshots: absent brand/header/help and tags, misplaced fallback scene layers and dark bands in both fresh/restored views. Same issue in 5.0 swangle emulator evidence; earlier swiftshader images and exact Chromium product layout clean. Native XML includes expected text within valid bounds, but actual PNG text regions from two broken swangle outputs show 0% bright glyphs vs earlier good native 40.8/15.3/24.7/23.5% and help7.33%; ANGLE shader link warnings actually recorded. Thus do not confuse valid accessibility tree with real pixels or infer a physical-phone defect. Added independent pure-stdlib PNG decoder + actual XML landmark luminance gate on two successive valid fresh/restored captures, and detached verification recomputes scores and hashes; old real corrupted artifacts RED, three old clean images GREEN, 2 valid/17 negative synthetic regressions. Capture large-font table only after modal genuinely closes and exact hand matches; distinct picker/table hashes, exact cards after system shade. First controlled corrective experiment changes only official `lavapipe` Mesa graphics backend (same full display/KVM/2 cores/3072MB) with zero-ANR and all nine operation gates retained; product CSS/Java unchanged. Actual final green and human review both clean lobby views required before delivery.

### R130 controlled native render correction, experiment 2 (not an extra iteration)
CI46684603506 official lavapipe boot/KVM and zero ANR, but actual backend reports `vulkan_mode_selected:lavapipe gles_mode_selected:swangle` and old five landmark fractions remained0 across 12 seconds of stable captures, so visual gate correctly failed. Digest-verified evidence ZIP15507572845 SHA8e5a36865f4de6cff3cc2e52bfaeb41dbd9850f53103ae0dd803f923f41169a4. The runtime asset hashes matched earlier candidate exactly; no product change in experiment1. Art independent diagnosis: inline vector folio remains drawn under a negative isolated stacking context and WebView compositor corrupts outside bound. Product correction paints the same local opaque WebP/gradient directly on poster, removes negative background layers/isolation and hides old editable SVG draft (no actual rendering), preserves gradients, titles, border, true two local venues, exact controls, same geometry; no new resources/permission. Independent 12 real browser A/B across fresh/saved/2 themes/3 sizes identical layout, mean absolute RGB difference0.772/255, not physical. Root 242 Node, actual three viewport venue and fresh/saved routes, source-bundle regression all PASS. Hold same lavapipe/GLES backend and same strict visual/zero-ANR/9 gameplay gates for controlled actual native test; no claim until real pixels and human view pass.

### R130 controlled native render correction, experiment 3 (not an extra iteration)
CI46685587324 flat product on lavapipe/ANGLE correctly restored hero-tag actual pixels (24.292%/22.622% vs 0) and removed fallback scene overdraw, but actual header title/subtitle/help still0, unrelated rectangular tiles misplaced and zero game ANR. Artifact15510705217 SHA7e648253c4b525800a865aed0a51384819a168fc453ca990a3fd5754c55cac17, visual gate correctly refused. Preserve the lower-compositing-cost product improvement, switch controlled graphics backend to documented modern `swiftshader` direct (not deprecated indirect), expecting GLES direct rather than ANGLE. Same full display/KVM/CPU/memory, strict zero ANR, nine actual native tests, fresh/restored two-frame pixel gate, distinct real picker/table and actual card identity. No claim until real CI + human full-screen examination. Further header simplification only if evidence warrants.
