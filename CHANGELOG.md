# 更新日志

## v1.40.0（2026-12-22）

### 插件契约 v2 与内容包机制（本地预演版）

- **插件契约 v2**：新增 `plugin_host.py`（纯逻辑，不依赖 Tk）：`PluginHost` 生命周期状态机（`idle → loading → ready / failed → unloading`），记录加载次数、失败次数、重载次数、最近耗时与最近错误；`EventBus` 作为插件间唯一事件通道，单个订阅回调抛异常只记录日志、不影响其他订阅者；`run_guarded` 为非 UI 操作提供守护线程 + 超时兜底，`Deadline` 提供协作式超时检查。`plugins` 模块继续保留原有 `add_plugin / remove_plugin / sync_plugins / load_plugins` 接口，新增 `reload_plugin`、`plugin_health_snapshot`、`publish_plugin_event`；构建失败只影响该插件，停用前调用可选 `on_plugin_disable / on_plugin_unload` 钩子（兼容有参/无参签名）。
- **内容包机制**：新增 `content_packs.py`，`ContentPackManager` 负责内容包目录扫描、zip 安装（拒绝路径穿越、可执行文件、超限体积与符号链接）、manifest 校验（`schemaVersion / id / name / version / type / minAppVersion / files`，禁止 `entry / main / script / hooks` 等可执行字段）、版本兼容校验、预览、启用 / 停用与卸载；启停状态原子写入 `content_packs_state.json`，损坏自动隔离为 `.corrupt-<时间>`；卸载同时移除内容包目录与状态项，不留暂存目录。支持 `skin / sound / accessory / decoration` 四类纯数据素材。
- **自检**：`selftest_exe.py` 的插件完整性检查保持 17 个内置插件，新增 `plugin_contract`（生命周期/事件隔离/超时/manifest 校验）与 `content_packs`（安装/启用/预览/卸载无残留）两项检查；双版自检项由 59 项增至 61 项。
- **测试**：新增 `tests/test_v140_plugin_contract.py` 13 项（semver/manifest、生命周期故障隔离、事件总线异常隔离、钩子容错与超时、Deadline、插件构建故障注入与重载、内容包安装/启停/预览/卸载、非法包拒绝、损坏状态恢复、非法 id 拒绝，另含 4 项真实 Tk 卡片回归：`_icon` 可调用守卫、点歌卡片构造、重复 sync/reload 不重复、失败构造清理半成品）；详见 `docs/最终检查.md`。
- **热修（2026-12-22）**：修复 v1.40.0 初版插件契约改造引入的点歌插件严重缺陷。根因有二：① 模块末尾目录登记循环误用 `for _k, _icon, ...`，把模块级 `_icon()` 辅助函数覆盖成字符串 `📋`，导致 `LyricsPlugin.__init__` 在 `_icon(...)` 处抛 `TypeError: 'str' object is not callable`，卡片只建到一半就失败；② `build_plugin()` 失败后未清理已经 `pack` 到 `plugin_frame` 的半成品控件，后续每次 `sync_plugins` 重试都再叠一张只有“🎤 点歌”标题的空壳卡片，最终出现三张重复点歌卡片。现改为循环变量使用 `_cat_*` 前缀、`build_plugin()` 失败时销毁本次新建的残留控件并仅在成功时登记 `_LIVE`；同时修复剪贴板监控在剪贴板为空时每秒写 `soft_error.log` 的噪声。双版 EXE 已重新构建，真实 PetWindow 与全部 17 个内置插件构造/重复同步回归均通过。
- **插件全面审计热修（2026-12-22，未改版本号）**：对全部 17 个内置插件做真实 Tk 交互与网络/音频/截图回归后，修复审计发现的全部缺陷：① 待办按优先级排序展示却用显示索引操作原始列表导致勾选/删除错项，并兼容旧字符串待办、修正目录描述；② 翻译语言显示名与代码双向映射写反导致初始化标签错误、目标语言永远回退 `zh`、中译英输出中文，现改为统一 `_label_to_code/_code_to_label`，本地词典只在目标语言方向匹配；③ 点歌设置保存后同步 `music_source/source_var/音源按钮`；④ 截图目录缺失自动创建、不可用时回退默认目录并提示，PowerShell 兜底保存后校验文件真实存在；⑤ 新闻离线兜底不再把天气/待机占位文案伪装成新闻，改为“暂无新闻，请检查网络连接”；⑥ 今日运势空时间不再写 `ValueError` 错误日志，系统状态 PDH 预期失败仅记录到内存降级表而不刷 `soft_error.log`；⑦ 便签/剪贴板/翻译齿轮清空操作增加确认框，取消不丢数据。新增 7 项热修回归测试（`tests/test_v140_plugin_contract.py` 共 20 项），真实 MyMemory 中译英返回 `Hello.`、待办混合优先级操作、点歌设置同步、截图目录与兜底文件校验、新闻离线兜底、日志噪声与齿轮确认均通过；全量 pytest **522 passed, 5 subtests passed**，Node **20/20**，异常静默审计关键链路通过。
- **桌面右键卡顿热修（2026-12-24，未改版本号）**：修复键鼠舞台透明无边框窗口整块矩形拦截桌面右键的问题。前端每 80ms 生成 96×80 透明命中位图并经 `set_stage_hit_mask` 下发；Rust 舞台壳每 24ms 依据光标位置切换鼠标穿透，仅不透明像素与可见按钮响应，鼠标按下及窗口拖动期间保持当前状态，显式 `clickThrough=true` 始终穿透，macOS 轮询为空操作。同步为修饰键与鼠标键增加 700ms 粘键看门狗，连续检测到物理键已松开但内部仍按下时补发释放，锁屏、设备移除与会话复位时清空追踪。本地源码版与 YB 版均重新构建并实测：透明区右键弹出系统桌面菜单，角色区右键弹出桌宠菜单，左键拖动正常且拖动后透明区仍可穿透；本地版全量 pytest **522 passed, 5 subtests passed**。YB 版 `YIERBUBU.exe` 147,522,120 字节，SHA256 `4eee878f3983b74aba4e8760b2738d22d4d233652cb5dbb8d7dc2ba15f25eaff`。
- **发布口径**：本地保留完整源码；公开仓库只同步发行版 EXE、README、CHANGELOG、许可与展示图片，不上传任何源码。v1.40.0 当前为插件审计 + 右键卡顿热修版本，热修不改变版本号。

## v1.39.0（2026-12-22）

### 键鼠舞台生命感与长周期里程碑（本地预演版）

- **活跃度状态机（宿主侧）**：新增 `stage_life.py` 的 `StageLifeEngine`，按真实键鼠活动、听歌状态与舞台会话计算 `active / short_idle / long_idle / deep_idle / suspended` 五档状态（60 秒 / 180 秒 / 480 秒阈值，听歌时保持活跃）；与舞台前端既有 60 / 30 / 15 / 8 fps 渲染分档对齐，暂停、切回经典或舞台未运行一律标记暂停并冻结计时。
- **长周期里程碑系统**：持久化累计有效按键、鼠标活动、听歌时长、键鼠舞台陪伴时长与经典↔舞台切换次数；内置 11 个里程碑阈值（按键 500/2000/5000、鼠标 500/2000、听歌 15 分钟/1 小时、陪伴 30 分钟/2 小时、换班 10/50 次）。达到阈值只解锁徽章与低频小演出，不锁定任何既有功能。
- **延后、冻结与恢复**：完整前台窗口/全屏、游戏模式、安静模式、暂停键鼠或省电标记（`stage_power_saving`）时自动延后小演出；暂停期间不计按键、鼠标、听歌与陪伴时长；`stage_life.json` 使用唯一临时文件 + `fsync` + `os.replace` 原子写入并保留 `.bak`，主文件损坏时自动隔离为 `.corrupt-<时间>` 并从备份恢复；重启后保留全部进度与待播里程碑。
- **低频小演出与换班交接**：新增无边框置顶、不抢焦点（`WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW`）的 `StageLifeOverlay` 卡片，里程碑触发时播放约 5.2 秒徽章/彩屑/进度条小演出，支持卡片内「再播一次」与「收起」；经典↔舞台切换增加约 2.1 秒「换班完成」提示，快速启停会复核当前模式，不静默抢焦点、不重复弹出。经典桌宠不新增听歌律动等舞台功能。
- **宿主接入与快照**：`StageLifeMixin` 在舞台启动/收尾时采集输入（Raw Input 失败时用 `GetLastInputInfo` 兜底，同键自动重复只计一次，鼠标移动按 40px 累计、点击/侧键/滚轮各计 1 次）并周期落盘（15 秒节流 + 启动/收尾/里程碑强制保存）；`stage_plugins.json` 附加只读 `life` 快照（活动状态、计数、已解锁数量、最近里程碑），旧前端/Rust 外壳自动忽略，无需重编外壳。
- **测试**：新增 `tests/test_v139_stage_life.py` 17 项（假时钟状态机、暂停冻结、里程碑一次解锁/待播/送达/重播、跨阈值队列、全屏/游戏/安静/省电延后、原子保存与备份恢复、输入去重/鼠标累计、宿主契约与小演出 smoke）；相关文档/版本/阶段定向测试 120 项通过；全量 pytest **502 passed, 5 subtests passed**；Node 测试 **20/20**；异常静默审计关键链路通过；双版 EXE `--selftest` 均 **59/59 PASS**；隔离数据目录启动 YB 版实测自动拉起内嵌 Tauri 舞台外壳并写出 `stage_plugins.json.life` 与 `stage_life.json`，无 `soft_error.log`。
- **本地预演范围**：本轮只改 Python 宿主侧与文档，未改 Rust 外壳/前端 dist、未重编外壳、未上传 GitHub；本地双版 EXE：`YIERBUBU.exe` 147,490,367 B / SHA256 `bd04fa5da4e7ae1966ce65698538c426f487e14612f3038b0d691d2684f6ed32`、`布布一二桌宠_v1.39.0.exe` 147,494,420 B / SHA256 `b0b315f9027ac44eb4a5eb20d25b782a26e3e0b81904b91af1d0304cd4a47d69`，备份轮换为 `src_v1.39.0`、`src_v1.38.0`。

## v1.38.0（2026-12-22）

### 底座收口：舞台桥接协议、安全拆分、输入复位与配置备份恢复（本地预演版）

- **版本化舞台桥接协议**：新增 `pet_stage_bridge.py`，集中管理 `stage_command.json` / `stage_ui.json` / `stage_plugins.json` / `stage_plugin_command.json` 的原子读写（唯一临时文件 + `fsync` + `os.replace`）、字段白名单校验与损坏命令清理；`stage_plugins.json` 附加 `schemaVersion: 1` / `updatedAt`，旧 Rust 外壳与前端 dist 读取时自动忽略未知字段，无需重编外壳。插件启用命令增加 900 ms 宿主兜底关闭舞台，防止前端或外壳异常时停留在舞台。
- **`pet_window.py` 安全拆分**：将舞台命令/快照/插件菜单、舞台启停收尾、经典点歌听歌同步与模式切换封装迁入 `StageBridgeMixin`（`pet_window.py` 约 443 KB → 430 KB，方法名与调用点不变）；输入复位在进入/离开舞台、暂停键鼠、关闭经典键鼠时统一执行，收尾清理未消费的待打开设置标记。
- **配置状态备份与损坏恢复**：每次成功保存前把上一代正常配置原子写入 `config.json.bak`；主配置损坏时优先从备份恢复，并把损坏原件改名为 `config.json.corrupt-<时间>` 保留；没有可用备份时维持原只读策略，绝不覆盖原件。首次创建配置也会生成备份。
- **测试**：新增 `tests/test_v138_base_consolidation.py` 10 项（桥接快照/命令白名单/原子写入、UI 字段保留、插件启用兜底关舞台、暂停与经典切换输入复位、舞台收尾复位、配置备份恢复/无备份只读、拆分契约）；修正 `test_v137_stage_upstream.py` 对动作结束后像素差的误判（道具像素已归零、待机呼吸仍会造成相对旧基线的差异）；同步版本断言与 `.bak` 相关用例。
- **测试**：全量 pytest **485 passed, 5 subtests passed**；Node 测试 20/20；异常静默审计通过；修正自检中 GIF 循环回到同帧导致的偶发误判（改为断言过程中出现过其他帧）。
- **本地预演范围**：本轮仅修改 Python 侧并完成本地测试与双版本构建，未改动 Rust/前端、未重编 Tauri 外壳、未上传 GitHub；`YIERBUBU.exe` 147,458,573 B、`布布一二桌宠_v1.38.0.exe` 147,463,374 B，双版 `--selftest` 均 **59/59 PASS**，详见 `docs/最终检查.md`。

## v1.37.3（2026-12-22）

### 键鼠舞台菜单补齐：插件子菜单 + 关于页 + 花朝赞赏码 + 经典点歌识别

- **舞台菜单关于页 / 花朝赞赏码**：`redice_web/src/petUi.ts` 的右键菜单新增「关于」与「🌷 花朝赞赏码」；信息页复用菜单面板窗口展示并可自适应扩宽至 560 px，展示版本、本地/分享版说明、可用形象数、已启用 / 全部插件数、生效快捷键、能做什么、作者与 IP 原创作者致谢、主页 / 项目地址、查看赞赏码入口；赞赏码页展示与经典窗口一致的专属赞赏卡图片与文案。信息页打开时菜单窗失焦不再自动收起，支持「返回」「关闭」、Esc 逐级返回以及外部链接打开（Rust `open_url` 命令，仅放行 http/https）。头像、赞赏卡素材在构建时打进前端包，版本与统计由经典宿主写出快照同步。
- **舞台插件子菜单与经典桌宠联动**：新增「插件」子菜单列出全部插件及启用状态；点击未启用插件时经 Rust `stage_plugin_action` 写入 `stage_plugin_command.json`，经典宿主在 Tk 线程增量加载该插件（不重建其它插件），同时舞台写 `enabled=false` 并关闭舞台回到经典窗口；点击已启用插件则原地停用并留在舞台。子菜单底部「到经典桌宠查看全部插件设置」会关闭舞台并让经典窗口直接打开设置页「插件」分页。经典宿主启动舞台前写出 `stage_plugins.json` 快照（`redice_pet.py` 新增两类文件定位函数，Rust 新增 `stage_plugins` / `stage_plugin_action` 命令）。
- **经典点歌插件播放状态接入舞台听歌律动**：由于 Windows MCI 别名按线程归属，后台听歌桥线程无法直接查询经典 Tk 线程打开的 `bubu_music` 别名；改由经典宿主在 Tk 主线程每 650 ms 只读查询 `status bubu_music mode`，并把播放状态与当前曲目（`plugins.set_local_music_source` / `local_music_source`）写入 `MusicBridge.set_local_state()`。`/music` 在外部播放器未播放时合并本地状态，暂停/停止立即转为未播放，外部播放器播放时仍优先；舞台沿用既有自动临时戴耳机与听歌律动逻辑。
- **测试**：新增 `tests/test_v1373_stage_menu_music.py` 9 项（前后端与 Rust 契约、MusicBridge 本地状态合并与外部优先、IPv4/IPv6 双回环、真实 MCI 播放/暂停/停止探测、插件命令消费与打开设置联动、Playwright + Edge 菜单/插件启用回经典/关于页/赞赏码图片加载/失焦不收起/Esc 逐级返回）；同步更新既有版本断言。全量 pytest **475 passed, 5 subtests passed**；Node 测试 `stageUpstream` 10/10、`stageFxCore` 10/10；`tools/audit_exceptions.py --check` 关键链路未发现裸静默。
- **外壳重建**：通过临时 CI 分支 `ci/stage-v1.37.3` 触发 GitHub Actions `build-stage.yml` run `50978688087`（commit `b2263fd`）重建 Tauri 外壳（`redice_tauri.exe` 7,192,576 B / SHA256 `8a92602ed0931766efacd050b639c6e101c64165df2ccf9c5aa95d5ea137fa38`，内嵌 v1.37.3 前端资源）并更新 `build_info.json`；构建完成后立即删除临时分支，公开仓库 `main` 全程保持仅发行物。
- **双版构建与自检**：`YIERBUBU.exe` 147,450,468 B / SHA256 `5e18df58e86232262ad1b1600774efbb0d3a48ba8734f0ba1fbe3c8f9c5a6259`；`布布一二桌宠_v1.37.3.exe` 147,453,913 B / SHA256 `b4770e9faeb4f3cb2d4d5db110c237139262edfce9dace70908f8d3d832ced13`；双版 `--selftest` 均 **59/59 PASS**。以隔离 `BUBU_DATA_DIR` 启动 YB 版实测自动拉起内嵌 `redice_tauri.exe` 并显示 `RedIceStage` 窗口，生成 `stage_plugins.json`（版本 1.37.3、17 个插件、450 个可用形象），未产生 `soft_error.log`。
- **公开仓库发布与旧版清理**：同步 `v1.37.3` Release 与仓库根目录 `YIERBUBU.exe`、中英文 README、CHANGELOG；按本次要求清空旧版本 Release 中的 exe 附件，并进一步删除全部旧版本 Release 条目与对应 Tag（GitHub 自动生成的版本 .zip / .tar.gz 归档随 Tag 一并移除），仅保留 `v1.37.3` Release 与 Tag。

## v1.37.2（2026-12-22）

### 键鼠舞台：音乐自动识别修复 + 上游久坐休息提醒

- **音乐识别根因修复**：原 `syncMusicMonitor()` 要求当前角色已经戴着耳机才开始轮询听歌桥，而默认配饰 `off` 时永远不会戴耳机，形成死循环；同时 `listen` 手动听歌会把配饰永久改成 BearPods Max。现改为只要设置页未关闭 `autoMusic` 就持续轮询（350ms，省电 1s），即使配饰为 `off`，检测到支持的音乐播放器放歌也会临时戴上 BearPods Max 跟随律动，停播宽限 4 秒后自动平滑摘回，不改写常驻配饰；手动「🎧 听歌律动」同样只临时戴/摘耳机。`music_bridge.py` 同时监听本机回环的 IPv4 与 IPv6 地址，解决 `localhost` 优先解析 IPv6 时连接失败/超时；设置窗修改通过 `storage` 事件实时同步主舞台。
- **上游久坐休息提醒**：移植 RedIce007/YIERBUBU commit `753a7f8`（`src/restReminder.ts`）绘制与提醒流程：设置页新增「久坐休息提醒」开关、20/30/45/60/90 分钟间隔、避开摸鱼/玩手机或固定间隔；到点揉脸提醒并弹出可点击云朵按钮，点击/超时后伸懒腰恢复计时；游戏/换班/手动互动自动顺延。
- **测试**：新增 `tests/test_v1372_music_detect.py` 6 项（源码契约、IPv4/IPv6 双回环桥、Playwright+Edge 自动临时戴耳机与停播摘回、手动 listen 不改持久化配饰、休息提醒完整周期），全部通过；同步更新 `tests/test_v136_stage_upstream.py` 的 README 断言；全量 pytest **466 passed, 5 subtests passed**，Node 测试 10/10；`tools/audit_exceptions.py --check` 关键链路未发现裸静默。
- **外壳重建**：舞台源码推送仓库 `main`（commit `09fcb07`），GitHub Actions `build-stage.yml` run `50972127207` 重建 Tauri 外壳（`redice_tauri.exe` 6,879,232 B / SHA256 `a670d3851d967c12539144ac402d2c7715de505abf822874dbeca3adddb20c47`，内嵌 v1.37.2 前端资源）并更新 `build_info.json`。
- **双版构建与自检**：`YIERBUBU.exe` 146,826,847 B / SHA256 `eb9b10d823242846783fc2026dfb004ae6650878b86fe50e92b9bd62a79b51f4`；`布布一二桌宠_v1.37.2.exe` 146,831,995 B / SHA256 `c10cb7e4b2c787f41f189b2bb95c6c7588c00fa1d900482912f08c379c1d4df9`；双版 `--selftest` 均 **59/59 PASS**。
- **公开仓库仅保留发行物**：发布后 `main` 仅保留 `YIERBUBU.exe`、README、CHANGELOG、许可与展示图片，临时构建用源码目录与 CI 工作流已清除；`v1.37.2` Release 已创建并为 latest。

## v1.37.1（2026-12-22）

### 键鼠舞台：切换角色换班交接 + 待机动画完善

- **换班交接**：移植上游 RedIce007/YIERBUBU（commit `48cefa3`）`src/characterSwitch.ts`、`src/switchPoses.ts`，`drawUtils.ts` 新增 `poseSequence` 缓存；`redice_web/src/main.ts` 接入 `selectedCharacter / characterSwitch` 状态。切换一二 / 布布时先摘耳机，旧角色退椅离席、新角色两跳入场、双人击掌交接后走回座位（全程约 4.72 秒）；换班期间锁定键鼠互动、短待机与按键投影，快速来回切换先播完当前交接再执行最后一次选择；换班中退出会立即收口到最新角色再播蹬桌下班。
- **待机完善**：短待机触发概率对齐上游 `BUILTIN_TIMINGS`（0.35 → 0.5），调度改为每个空闲周期只掷一次骰子；摸鱼退出不再瞬间硬切，新增 1.34 秒收竿回位平滑过渡；手动点播的长待机（摸鱼 / 趴睡 / 玩手机）可被真实键鼠输入唤醒，手动短互动仍完整播完。
- **测试**：`redice_web/tests/stageUpstream.test.mjs` 补 `switchPoses` 七组序列校验（20/20 通过）；`tests/test_stage_hands.py`、`tests/test_v137_stage_upstream.py` 适配换班等待；新增 `tests/test_v1371_stage_handoff.py` 8 项（源码契约、真渲染换班帧与非空 / 差异校验、交互锁定、快速切换、换班中退出、摸鱼平滑退出、公开文档无敏感地址与路径），全部通过；全量 pytest 459 passed, 5 subtests passed。
- **外壳重建与双版构建**：舞台源码推送仓库 `main`（commit `d4c20ae`），GitHub Actions `build-stage.yml` run `50875328028`（在最终前端 dist 之后重编，确保外壳不早于前端）重建 Tauri 外壳（`redice_tauri.exe` 6,875,136 B / SHA256 `b1ea88573616281f08ade05749a4102e1c97cb700ed7d724ad923f78e9546401`，内嵌 v1.37.1 前端资源）并更新 `build_info.json`；随后本地构建双版 EXE：`YIERBUBU.exe` 146,818,824 B / SHA256 `1a98583dcfcf70e87efb2020108971a2fe543c6b80f38ef38e110309a8ac9e36`，`布布一二桌宠_v1.37.1.exe` 146,824,294 B / SHA256 `02bc8e72dd462737a1c01f5766c248961d88634f677ac377859697e95c7985aa`，双版 `--selftest` 均 **59/59 PASS**。
- **打包实测**：以隔离数据目录启动 YB 版 EXE，经典宿主按配置自动拉起内嵌 `redice_tauri.exe` 并显示 `RedIceStage` 窗口，WebView2 实际绘制出舞台角色与键盘（非空画布，抓取区域 37,370 种颜色），启动期间未写入真实用户配置目录。
- **公开仓库仅保留发行物**：公开仓库不再上传任何源码；已清理 `main` 上的 `redice_web/`、`redice_tauri/` 与 `.github/`，仅保留 `YIERBUBU.exe`、README、CHANGELOG、许可与展示图片；`tools/release.py --sync-stage-only` 已禁用，`sync_repo_root_exe()` 发布时会主动移除源码目录。
- **文档与许可**：`THIRD_PARTY_LICENSES.md` 补 `characterSwitch.ts` / `switchPoses.ts` 来源与上游 commit `48cefa3`；中英文 README、CHANGELOG、`docs/` 同步 v1.37.1，版本号统一至 1.37.1。

## v1.37.0（2026-12-22）

### 键鼠舞台回补上游 RedIce007/YIERBUBU 新动作：喝可乐、吃饼干（本地预演版）

- **新增道具动作**：从上游 `origin/main`（commit `7648873` 喝可乐、`48cefa3` 吃饼干）取回 `redice_web/vendor/redice/src/cola.ts`（11,670 B）与 `cookie.ts`（10,894 B），原样放入本 fork vendor 目录。
- **vendor 接线**：`drawUtils.ts` 新增 `appendRoundRect` / `fillRoundRect`（带 `ctx.roundRect` 回落）；`drumstick.ts` 导出 `ChewMouthPose / ChewCrumbsPose` 并开放 `drawDrumstickMouth / drawDrumstickCrumbs` 供饼干复用；`idleActions.ts` 增加 `cola / cookie` 的 `deskIdleEnterMs`、`BearIdlePose`、`deskIdlePoseAt`、`deskIdleExitPoseAt` 分支；`bearScene.ts` 接入可乐吸管/眯眼/斜眉/脸颊内收与饼干咀嚼/鼓腮/碎屑/巧克力豆绘制，保持本 fork `drawBobaCupAndArms` 5 参数签名不变。两项动作均不要求摘耳机（`actionRequiresHeadphonesOff` 为 false）。
- **前端与菜单**：`src/main.ts` 的 `InteractKind`、`interactMs`、`shortIdleActions` 加入 `cola`（6860 ms，权重 2）与 `cookie`（5930 ms，权重 2）；`src/petUi.ts` 舞台互动菜单「吃喝玩乐」新增「🍪 吃饼干」「🥤 喝可乐」，经 `bubu-command` 事件与 `petInteract` 打通；`redice_web/dist` 已重新构建。
- **测试**：`redice_web/tests/stageUpstream.test.mjs` 新增 v1.37 两项（cola 0..总时长扫参、cookie 咀嚼步进覆盖 {0,1,2,3}、退场与二次触发），Node 测试 19/19 pass；新增 `tests/test_v137_stage_upstream.py`，Playwright 实渲染等待入场动画结束后取基线，全画布（1200×1000）校验可乐红罐（>1000 像素）/饼干焦糖色（>1000 像素）道具像素、动作期间画面差异、结束后道具收起与可重复触发。
- **许可与文档**：`THIRD_PARTY_LICENSES.md` 增列 `cola.ts` / `cookie.ts`、上游 commit `7648873` 与 `48cefa3` 及喝可乐/吃饼干移植说明；README / README_EN / `docs/架构说明.md` / `docs/启动问题说明.md` / `docs/最终检查.md` 同步 v1.37.0，`selftest_exe.py` 的 `s_stage_fx` 标记加入「吃饼干」「喝可乐」。
- **外壳重建与发布**：已把舞台源码推送仓库 `main`（commit `9e21d31`），GitHub Actions `build-stage.yml` run `50865833163` 重建 Tauri 外壳（6,770,688 B / SHA256 `5fff593c4dd2035320523077ca1739eb3457eb24252f04b619bb8bf6056053b5`，内嵌 v1.37.0 dist）并写入 `build_info.json`；随后本地重打双版 EXE，经全量测试与自检后发布 v1.37.0。

## v1.36.0（2026-12-21）

### 键鼠舞台真正对齐上游 RedIce007/YIERBUBU `38cd64b`

- **耳机状态机闭环**：`vendor/redice/src/headphoneState.ts` 替换为上游 250 行完整实现（`HeadphoneController`、逐侧戴摘过渡、换型号先摘后戴、动作前自动摘、exit 排队、`onBlockerFinished`、`cancelAutoPending`）；新增 `headphones.ts`（逐侧戴摘过渡绘制）与 `renderCadence.ts`（`MotionCadence` / `idleInterval`）。`main.ts` 接入耳机偏好同步、动作前摘耳机、退场先摘完再蹬桌下班、叠叠乐拍飞后 `resetToOff` 并在阻塞结束后自动戴回。
- **叠叠乐耳机联动**：`headStack.ts` / `headStackFrames.ts` 换上游版，`drawHeadStackFrame` 接收 `WornHeadphones`；头戴耳机被拍飞并播落地动画，EarPods 走 `drawStackEarPods`。
- **听歌视觉与检测对齐**：`bearScene.ts` 接入听歌领结（`musicRibbon/musicBow`）；`music_bridge.py` 增加播放器白名单（网易云 / QQ 音乐 / 酷狗 / 酷我 / Spotify / Apple Music / iTunes）与 0.35 s 轮询；`main.ts` 仅当当前角色真正戴着耳机时以 350 ms 轮询（600 ms 超时防卡），浏览器 / 视频 / Wallpaper Engine 不触发。`off` 不再自动戴耳机，手动「听歌律动」才临时切 BearPods Max。
- **按角色配饰记忆**：`stagePrefs.ts` 新增 `accessories: {一二, 布布}` 与 `powerSaving`，旧全局字段自动迁移；`petUi.ts` 按角色读写配饰与高亮，设置页新增「省电模式」开关。
- **60 fps 分档与省电**：按键 / 互动 / 戴摘过渡 / 叠叠乐 60 fps，待机按 `idleInterval` 自动降速，听歌 30 fps（省电 15）、睡眠 15（省电 8）；`petGetFx` / `petFxStats` 暴露耳机状态、听歌监控与省电信息。
- **锁屏 / 切桌面 / 睡眠输入复位（Tauri 外壳）**：`Cargo.toml` 加 `Win32_System_Power`、`Win32_System_RemoteDesktop`；`input.rs` 新增消息窗口 `wnd_proc`、`SessionWatchers`（WTS 会话通知失败重试、电源通知、`EVENT_SYSTEM_DESKTOPSWITCH` 钩子）与 `WM_RESET_INPUT`（复位鼠标、通知前端 Reset、`reset_gate` 丢弃旧排队输入）。
- **文档与许可**：修正 README / README_EN 中 v1.35 超前的耳机描述，新增 RedIce007/YIERBUBU MIT 致谢段；`THIRD_PARTY_LICENSES.md` 更新移植与修改说明并纳入 `release.py` 发布同步；CHANGELOG / `docs/架构说明.md` / `docs/启动问题说明.md` / `docs/最终检查.md` 同步 v1.36.0。
- **测试**：新增 `tests/test_v136_stage_upstream.py`，更新 v1.34 / v1.35 版本与旧禁用断言；`npm run build`、Node 测试、全量 pytest、`audit_exceptions.py --check` 与双 EXE 自检通过后发布 v1.36.0。

## v1.35.0（2026-12-21）

### 键鼠舞台回补上游 RedIce007/YIERBUBU（2026-12-17 后新提交）+ 经典窗口移除叠叠乐

- **配饰与听歌律动（舞台）**：回补上游 `accessories.ts` / `airpodsMax.ts` / `overEarHeadphones.ts` / `earPods.ts` / `beihaiBear.ts` / `beihaiBearLogo.ts` / `musicMotion.ts` 并接入本 fork 的 `bearScene.ts`（头戴耳机头梁与耳罩、EarPods、听歌闭眼/摇摆/音符、`drawBubuEar`）；`stagePrefs.ts` 新增 `accessoryModel`（off / BearPods Max / BearPods(EarPods) / 北海巨熊）、`accessoryColor`、`autoMusic`；舞台设置页新增「耳机配饰与听歌律动」小节（型号芯片、随角色默认 + 多配色、自动听歌开关），互动菜单新增「🎧 听歌律动」手动开关。
- **叠叠乐（舞台）**：回补上游 `headStackMotion.ts` / `headStackFrames.ts` / `headStack.ts`，适配本 fork 渲染签名；`headStack` 进入互动与短待机池，支持双只叠罗汉、单只起跳欢呼、拍飞耳机、首次落地动画；`main.ts` 新增 `window.petTriggerIdle(kind)` 与 `petGetFx` 的 `activeIdle / idleExit / music / accessory` 字段。
- **系统播放检测桥 `music_bridge.py`（新增）**：Python 宿主启动本机只读 HTTP 听歌桥（仅本机回环可访问，CORS `*`，no-store），后台线程经 `winsdk` GSMTC 每 0.9 秒探测系统媒体播放状态；缺 winsdk / 端口被占用自动降级为 `available=false`，舞台手动听歌仍可用；`redice_pet.py` 启动/停止桥。`tools/yb_template.spec` / `local_template.spec` 显式加入 `music_bridge` 与 winsdk 的 `hiddenimports`。
- **经典窗口彻底移除叠叠乐**：删除 `head_stack.py`、`classic_rig.py` 的 `start_head_stack / head_stack_active / cancel_head_stack` 与渲染分支、`render_source.py` 的 `STACK_VEC`、`auto_behavior.py` 的 headStack 时长/权重、`idle_assets.py` 的 `BEHAVIOR_ASSETS["headStack"]`、`config.py` 与数据模板的 `enable_head_stack`、`settings_dialog.py` 的叠叠乐设置小节、`pet_window.py` 的触发/取消/菜单/待机分支；`selftest_exe.py` 的 `head-stack` 自检项替换为 `classic-no-stack`（校验经典窗口无叠叠乐残留且常规渲染正常），`s_stage_fx` 增补 v1.35 舞台产物标记与 winsdk 打包探测。
- **测试与文档**：删除 `tests/test_v133_head_stack.py`，新增 `tests/test_v135_stage_upstream.py`（经典无叠叠乐 + 舞台 vendor/前端接线/听歌桥协议/打包 spec/文档契约）；README / README_EN 叠叠乐与听歌章节改写为舞台版；docs/架构说明.md、启动问题说明.md、最终检查.md 同步。版本号升至 1.35.0，GitHub Actions 重建 Tauri 外壳后完成双版构建与发布。

## v1.34.0（2026-12-21）

### 键鼠舞台全面升级（A 档文档/设置 + B 档舞台前端 + 外壳 CI 出包）

- **投影增强 `redice_web/src/projectionFx.ts`（新增）**：按键投影从 `main.ts` 抽成独立层——`StageKeyProjection` 记录键位、开始时间、连击叠层、是否按住与松键时间；同一按键 0.46 秒内连击最多叠 3 层（键帽叠影 + 光锥根部叠弧），同时最多 6 枚投影。光锥改用 `ctx.rotate(angle)` 沿键盘平面的透视深度轴（`keyboardDepthAngle`）倾斜，键帽浮起方向用 `upVectorForDepthAngle()` 换算，不再死板贴屏幕竖直向上。按住不放：`holdRamp()` 缓出把光锥拉长到约 2 倍并叠渐变拖尾；松手后 `trailStrength()` 让余辉在 0.36 秒内渐隐。
- **纯计算核心 `redice_web/src/stageFxCore.ts`（新增）**：连击叠层 `nextComboStack`、长按缓出 `holdRamp`、拖尾衰减 `trailStrength`、投影寿命 `projectionExpiresAt`、贴合键盘面的浮起向量 `upVectorForDepthAngle`、视线缓动 `stepGaze`（径向限幅到单位圆、rate 8.5 / 6.0、最大速度 7/s、dt 非有限值归零防 NaN）与像素限幅 `gazePixels`（±3.2 / ±2.2 px）、帧率闸门 `allocateFrame`（30 fps 上限、不可见暂停、恢复首帧立即放行）。配套 Node 单元测试 `redice_web/tests/stageFxCore.test.mjs`（10 项，`node --test` 实跑；写测试时实测发现并修复了 `dt=NaN` 会传出 NaN 的缺陷）。
- **舞台主程序 `redice_web/src/main.ts`**：接入投影增强层并与真实按住态同步（`syncStageHeld`）；滚轮上/下刻度配色改为跟随当前键盘样式的主色 / 副色（不再写死粉青）；鼠标侧键（◀ 后退 / ▶ 前进）新增独立胶囊指示，按下点亮带光晕、松手渐隐，外壳未上报时以 DOM `mousedown/mouseup` button 3/4 兜底；视线跟随改走 `stepGaze` 缓动，待机 / 互动 / 穿透 / 退场时平滑回正；渲染循环加 `allocateFrame` 30 fps 闸门与 `visibilitychange` 隐藏暂停；`window.petGetFx` 扩展 `holdingCount / maxStack / wheelColors / sideButtons / frames / hiddenPaused`，新增 `window.petFxStats` 便于诊断。
- **深色皮肤 `redice_web/vendor/redice/src/keyboard.ts`**：新增 `keyboardFxColors(character, style)` 统一导出投影/滚轮/侧键配色；暗夜金属、黑金限定两种不透明深色皮肤在底板之后加 `drawDarkDeckFinish()`——四边内阴影、顶沿暖色反射、确定性 LCG 细噪点（64×64 平铺）与 1.4px 内描边，不再是糊成一片的纯黑。
- **设置文案（A 档）**：`redice_web/src/petUi.ts` 键盘页/鼠标页补推荐搭配与配色跟随提示（投影、长按拖尾、滚轮与侧键刻度随键盘样式配色）；`settings_dialog.py` 在「⌨️ 按键浮空投影」后新增同款推荐搭配说明；`ui_text.py` / `ui_text_en.json` 补齐 en 与 zh-TW 翻译。
- **Tauri 外壳侧键与图标**：`redice_tauri/src/input.rs` 扩展鼠标原始输入掩码与按键表（10 项），新增 `MouseButton::Back / Forward`（RI_MOUSE_BUTTON_4/5）；`tauri.conf.json` 打包图标从绝对路径改成相对路径 `icons/icon.ico`，使 CI 可编译。
- **外壳 CI 出包**：新增 `.github/workflows/build-stage.yml`（workflow_dispatch，windows-latest，Node 22 + Rust stable，`npm ci && npm run build` → `cargo build --release --locked` → 上传 `redice-tauri-<version>` artifact，含 `redice_tauri.exe` 与 `WebView2Loader.dll`）。`tools/release.py` 新增 `sync_stage_sources()` 与 `--sync-stage-only`，把 `redice_web` / `redice_tauri` 源码与工作流同步进公开仓库以支持云端编译；`redice_tauri/build_info.json` 记录外壳版本、CI run 地址、大小与 SHA256。
- **文档**：README / README_EN 扩写「🌌 键鼠舞台」独立章节（16 套键盘样式、8 鼠标质感 × 14 配色、长按拖尾与连击叠层、滚轮与侧键反馈、视线跟随、背景裁剪与缩放用法、入口、退场与 30 fps 性能说明、预览图 `?v=1340`），「🎹 键鼠也能换装」补预设搭配参考并同步版本号到 v1.34.0。
- **测试**：新增 `tests/test_v134_stage.py`（18 项：Node 实跑 10 项纯计算用例、前端源码契约、深色皮肤、dist 构建内容、Tauri 配置与侧键、外壳哈希记录、CI 工作流与发布脚本、README/CHANGELOG/设置翻译）。

## v1.33.0（2026-12-21）

### 叠叠乐演出（双只叠罗汉 / 单只起跳欢呼）

- **叠叠乐编排 `head_stack.py`（新增）**：纯计算模块（不依赖 Tk / PIL）。总时长 4400 ms：预备 620 ms → 起跳 540 ms → 落掌 → 压住 `releaseStartMs=440 ms` → 松掌 185 ms → 返跳 530 ms → 余韵 2085 ms；`make_layout(w, h, box, dual, main_slot)` 固定主角色 86% + 同伴 50% 比例并自动收进画布（600×300 时 fit≈0.708，主≈183 px、同伴≈106 px）；`pose_at(...)` 输出逐帧姿态（角色位置 / 尺寸 / 挤压 / 旋转 / 伸手 / 落掌点 / 爪印误差 / 拍飞进度）；`HeadStackShow` 管生命周期与 `takeoff / impact / release / push / land / done` 事件；`knock_ms_for_model` 区分 AirPods Max 460 ms 与 EarPods 300 ms。
- **矢量渲染 `classic_rig.py`**：新增 `start_head_stack(now, jumper)`（双只按场次 yier / bubu 交替，单只降级为原地起跳举手欢呼）、`head_stack_active(now)`、`cancel_head_stack(now)` 与 `_render_head_stack`。压住阶段主角被踩扁（`main_sy<0.93`、`main_sx>1.05`）并表情挤压，同伴用官方拆件手臂按肩点 / 落掌点 `_stamp_arm` 盖双臂，落掌位置误差恒为 0（验收线 ≤6 px）；起跳缩身在弧线前 42% 完成、返跳放大在 70% 后才增长，避免顶出画布；余韵弹跳做画布内 clamp。戴耳机时落掌瞬间拍飞耳机（抛物线旋转渐隐 + 星星），演完 `_acc.reset(now)` 复位为未戴、由窗口层下一拍按配置重新戴上，栈期间窗口层的 `set_headphones_wanted` 被忽略；没戴耳机则冒星星 / 爱心粒子。实测双只全 125 帧渲染均值约 4 ms/帧（预算 40 ms）。
- **渲染源 `render_source.py`**：新增 `STACK_VEC = "stack_vec"` 状态与 `on_head_stack(jumper, snapshot, now)` / `cancel_stack(now)`；4400 ms 自动退出：还在听歌回 `MUSIC_VEC`，否则交叉淡化回 GIF；点击反应 `on_reaction`、开始打字 `on_typing_start`、贴纸档 / 禁止矢量、切班等都会立刻打断并回站立，贴纸档 `on_head_stack` 返回 False。
- **窗口层 `pet_window.py`**：`PetCanvas` 新增 `trigger_head_stack / cancel_head_stack / head_stack_active`；`_begin_idle("headStack")` 在皮肤查找之前分流到 `_begin_head_stack_idle()`——不换皮肤、不写 config、不换形象；`_end_idle` 先撤气泡再取消演出；`_idle_kind_allowed` 尊重 `enable_head_stack` 与减弱动态；`_auto_block_reason`、`_typing_tick`、`_breath_tick`、`_music_blocked` 都把叠叠乐当作进行中的矢量演出处理；右键菜单（普通菜单 + 原生兜底菜单）新增「🧸 叠叠乐」随时点播，失败时提示贴纸档 / 减弱动态。
- **调度 `auto_behavior.py`**：`DURATIONS["headStack"]=4.4`、`MIN_GAP=300.0 s`、加入 `SHORT_KINDS`（不进长待机与连招链），五时段情境权重 0.6 / 0.6 / 0.7 / 0.4 / 0.3；`_pick_short` 中叠叠乐固定 0.6× 权重，不被「很久没播」的 1.6× 提权翻上来。`idle_assets.py` 登记 `BEHAVIOR_ASSETS["headStack"]` 三模式均为不换皮肤的矢量演出。
- **设置与配置**：`config.py` 与 `data_default/config.json` 新增 `enable_head_stack`（默认开）；设置页「外观与互动」新增「🧸 叠叠乐演出（v1.33）」小节。
- **测试与文档**：新增 `tests/test_v133_head_stack.py`（40 项）覆盖时间轴边界、布局比例与画布适配、落掌误差、压扁与松掌、起跳返跳弧线、单只降级、拍飞时序、事件轮询、ClassicRig 双只 / 单只渲染、耳机拍飞后重戴、中途打断、连续 5 次无漂移、逐帧耗时、RenderSource 进入 / 4400 ms 自动退出 / 点击与打字打断 / 贴纸档拒绝 / 结束后回律动、调度冷却与低权重、配置模板同步、窗口层分支与菜单接线。`selftest_exe.py` 新增 `head-stack` 自检项。全量 **382 + 40 = 422 passed, 5 subtests passed**；`tools/audit_exceptions.py --check` 通过。README / README_EN 新增叠叠乐章节并同步 v1.33.0。

## v1.32.0（2026-12-21）

### 耳机配饰与听歌律动

- **耳机配饰 `accessories.py`（新增）**：AirPods Max 风格参数化矢量耳机（银色 / 午夜黑两色），状态机与 RedIce 桌宠对齐：`off → putting_on → wearing → taking_off → off`，戴上 1850 ms、摘下 1550 ms；切色时先摘后戴；叠图在 300×300 画布 2 倍超采样抗锯齿绘制，耳罩 + 头梁 + 网罩 + 耳垫 + 高光全部参数化。戴耳机时角色缩到 86% 并保持底部对齐，窗口尺寸不变，为头顶头梁留出空间。
- **听歌律动 `music_motion.py`（新增）**：纯数学律动曲线（100 BPM、24 拍 14.4 秒无缝循环），输出倾角 / 起伏 / 前倾 / 横向位移 / 闭眼量 / 点头；进入延迟 0.8 s、淡入 0.6 s、暂停 0.28 s 淡出（0.2 s 内基本回正）；每 4 拍冒一个音符；减弱动态时幅度降到 35%。
- **外部播放器监听 `music_monitor.py`（新增）**：WASAPI `IAudioSessionManager2` 只读枚举系统音频会话，先把会话 QI 到 `IAudioSessionControl2` 再取进程名，只认白名单 `cloudmusic.exe / QQMusic.exe / KuGou.exe / kwmusic.exe / Spotify.exe / AppleMusic.exe / iTunes.exe`——`wallpaper64.exe` 长期 Active 不会误触；轮询空闲 1 s、命中 0.15 s、失败退避 15 s，只读不控制播放与音量。
- **渲染接入**：`classic_rig.py` 接入耳机叠图与律动位移（倾角 / 起伏 / 前倾 / 横移）与音符；`render_source.py` 新增 `MUSIC_VEC` 状态：待机放歌满 0.8 s 经交叉淡化进入律动，互动 / 打字结束后若还在放歌则回到律动，停歌且耳机摘完再淡出回 GIF；`pet_window.py` 的 `PetCanvas` 每拍驱动监听与戴摘（摸脸摸头、遮挡反应、待机大动作时先摘），静态图待机且未开减弱动态时保留 8 fps 低频节拍用于发现放歌；`_music_state()` 改为「外部监听优先、MCI 兜底」。
- **设置与配置**：`config.py` 与 `data_default/config.json` 新增 `enable_headphones`、`headphone_model`、`headphone_color`、`enable_music_groove`；设置页「外观与互动」新增「🎧 耳机配饰与听歌律动」小节（开关、型号、配色、律动开关）。
- **测试与文档**：新增 `tests/test_v132_music_headphones.py`（24 项）覆盖状态机时长、切色先摘后戴、两色叠图差异、律动包络/暂停回正/音符/减弱动态、白名单精确匹配、轮询节流与失败退避、缩身贴底、RenderSource 各状态切换、`_music_state` 外部优先与 MCI 兜底、配置模板同步。全量 **382 passed, 5 subtests passed**；`tools/audit_exceptions.py --check` 通过。README / README_EN 新增耳机章节并同步版本 v1.32.0。

## v1.31.0（2026-12-21）

### 输入状态复位：锁屏 / 睡眠唤醒 / 切换桌面后不再残留按键

- **问题根因**：Windows 在锁屏、睡眠、切换虚拟桌面 / UAC 安全桌面时会直接截断按键流，`WH_KEYBOARD_LL` 收不到对应的 `keyup`。按键停在“按下态”：键帽不弹起、按键投影不消失、矢量角色的双爪一直按在键盘上，直到再次按到同一个键才会恢复。
- **底层钩子 `input_hook.py`**：
  - 注册 `WTSRegisterSessionNotification`（`WM_WTSSESSION_CHANGE` 的锁屏 / 解锁 / 远程连接）、`RegisterSuspendResumeNotification`（`WM_POWERBROADCAST` 的挂起 / 恢复）与 `SetWinEventHook(EVENT_SYSTEM_DESKTOPSWITCH)`（切换桌面），三条来源经纯函数 `reset_reason_for(message, wparam)` 归一为 `session_lock / session_unlock / session_remote / suspend / resume_automatic / resume_suspend / desktop_switch`。
  - 会话通知注册失败（个别精简系统）时用 2 秒 × 15 次的 `WM_TIMER` 重试，并在 `session_watcher_ok()` 暴露真实注册结果，不再静默假成功。
  - 钩子线程收到复位后仅做内存标记并清空按下表与事件队列（`_trigger_reset`），跨线程高频触发自动合并；主线程通过 `consume_reset()` 取走原因，不会重复触发。
  - `stop()` 先 `_teardown_session_watchers()` 注销会话 / 电源 / WinEvent 三类监听，再清理字段；同进程内停启多次不会泄漏或重复注册。
- **窗口层 `pet_window.py`**：`_pump_input` 每拍先消费复位，经 `_apply_input_reset(reason)` 只清「输入演出」这一层——`TypingLayer.reset()`（弹起全部键帽、清按键投影）、`InputScene.reset()`（放下双爪、退出打字姿态）、取消打字结束定时器、清 `_key_times` 与 `_typing_active`、调用 `pet.stop_typing()`；任一层异常只记 `_soft_error` 不影响另一层。不动对话、拖拽、待机与主动作，下一次按键自然重新进入打字态。
- **配置**：`config.py` 与 `data_default/config.json` 新增 `input_reset_on_session`（默认开）与 `input_reset_log`（默认关，开启后在控制台打印复位原因）。
- **测试**：新增 `tests/test_v131_input_reset.py`（19 项）——复位原因映射、真实钩子注册与锁屏 / 唤醒 / 桌面切换消息投递、高频合并、停启复用、`TypingLayer.reset` / `InputScene.reset`、`_apply_input_reset` 与 `_pump_input` 开关与容错。全量 **358 passed, 5 subtests passed**；`tools/audit_exceptions.py --check` 通过。


## v1.30.1（2026-12-20）

### 托盘/热键/称呼修复与猜拳小游戏重做

- **托盘右键菜单修复**：`system_tray.py` 拆分时遗漏 `from i18n import tr`，导致 `_show_tray_menu()` 内 14 处 `tr(...)` 抛 `NameError` 并被吞、托盘右键菜单完全打不开；现补齐导入，并将 `CreatePopupMenu / AppendMenuW / TrackPopupMenu / DestroyMenu / SetForegroundWindow` 等全部改为局部 `WinDLL` 并声明完整 64 位原型，异常写入 `soft_error.log`（不再只打印到无 stdout 的窗口版进程）。
- **托盘回调兼容 v3/v4**：新增 `_shell_notify` / `_set_tray_version` / `_decode_tray_callback`，同时识别系统默认的 v3 裸消息与 `NOTIFYICON_VERSION_4` 的 `NIN_SELECT / WM_CONTEXTMENU` 打包回调；读取版本协商结果，避免部分系统右键/左键无响应。
- **双版本托盘图标重绘**：重写 `tools/make_tray_icon.py`，生成 16/20/24/32/40/48/64 多尺寸 ICO；YB 版为天蓝暖杏圆角方徽章（白一二+棕布布睁眼微笑），本地版为雾紫粉圆形夜景徽章（月牙、睡帽、闭眼两只+粉被子），16px 平均 RGB 差异由 11.48 提升到 56.13/255，轮廓也有明显区分，解决两个版本托盘图标难以辨认的问题。
- **经典桌宠待机称呼异常修复**：`pet_window.py:_idle_say()` 原先在 `PetCanvas.master`（实际为 `tk.Frame`）上调用 `_user_address()`，每 18–35 秒抛一次 `AttributeError` 并回退成“一二姐”；改为从 `_app` 取称呼回调并在无回调时安全回退，日志不再刷错误。
- **全局热键降级路径修复**：`hotkey.py:_poll_fallback()` 使用未定义的 `user32`，降级时静默退出导致全局热键失效；现改用局部 `WinDLL` 并声明 `PeekMessageW` 原型。
- **猜拳小游戏重做**：`minigames.py` 的 `RPSGame` 全新界面（650×572）：顶部记分板（左右计分卡、5 胜场圆点、连胜提示、局数）、中央暖色舞台（官方一二/布布静态形象随胜负切换表情）、矢量手绘石头/剪刀/布手型（可换袖口色、掌心软垫与指尖高光，不再依赖 Emoji 字体）、悬停/禁用手势卡片、倒数三拍与出拳动画、胜负柔光与星芒、结束覆盖卡与「↺ 再来一局」；修复 `create_arc` 使用无效 `-end` 参数导致剪刀手势在舞台/按钮上报错的问题。
- **文档与测试**：README / README_EN 版本同步 v1.30.1（保留键鼠舞台十六套键盘样式、八种鼠标材质、十四种色调的皮肤预览与说明）；新增 `tests/test_v1301_fixes.py` 覆盖托盘回调解码与菜单调用、热键兜底、待机称呼、双版 ICO 多尺寸与区分度、猜拳各状态绘制。

## v1.30.0（2026-12-20）

### 稳定性净化、文档收口与发布自动化（含 v1.29.0 稳定性阶段）

- **冻结版资源路径热修**：新增只读资源根 `RESOURCE_DIR`（冻结版指向 PyInstaller `_MEIPASS`，源码版指向项目根），修复打包版窗口图标、托盘图标、首次启动模板和摸头人手 `hand_pat.png` 错从 `%APPDATA%` 读取的问题；自检新增 `resource-paths` 项，新增 `tests/test_v130_hotfix.py` 回归测试；发布脚本改为先同步仓库根 EXE/README 再创建 Release，保证新建 Tag 指向最新提交。
- **测试/自检数据隔离**：新增 `BUBU_DATA_DIR` 只重定向可写运行数据（`CONFIG_DIR` / `MUSIC_CACHE_DIR`），资源根 `APP_DIR` 保持不变；`main.py --selftest` 与独立运行 `selftest_exe.py` 自动创建临时数据目录并在退出时清理，pytest 通过 `tests/conftest.py` 使用独立临时目录。全量测试与两次源码自检后，正式 `data/soft_error.log` 零增长。
- **诊断噪声治理**：`chat_window._detect_local_llm()` 对 400/403/404/405、连接失败与超时等预期探测结果静默并缓存 8 秒；只有真正的解析异常才写入 `soft_error.log`。清理历史 208 行全噪声日志。
- **聊天窗口生命周期修复**：销毁时标记 `_destroyed`、取消 after 并解绑 `<Destroy>`；延迟 `fit()` 在窗口/控件已销毁后安全返回，不再抛 Tk 异常。
- **小游戏窗口抖动修复**：`_GameWindow` 继承 `SafeAfterMixin`，使用 `bubu_game_<pid>_<序号>` 唯一窗口名，`close()` 取消全部 after 回调；`tests/conftest.py` 为 `tk.Tk()` 增加 TclError 退避重试。
- **静默异常治理扩大到外围模块**：`plugins/__init__.py`、`music_providers.py`、`weather_service.py`、`settings_dialog.py`、`ui_kit.py`、`minigames.py` 共 278 处裸静默分支接入 `_soft_error`；`tools/audit_exceptions.py --check` 的关键文件集合从 10 个扩到 16 个。新增治理工具 `tools/soften_silent_exceptions.py`。
- **模块拆分**：`SystemTray`（567 行）拆到 `system_tray.py`，`KeyboardOverlay`（90 行）拆到 `keyboard_overlay.py`，`pet_window.py` 由 9,815 行降到 9,158 行，仍重新导出两个类保持兼容；顺带修复历史脚本在 `pet_window.py` 顶部遗留的 5 处无效 `except` 注释写法。
- **文档同步**：README / README_EN 版本统一为 v1.30.0；重写 `docs/最终检查.md`，更新 `docs/架构说明.md`；新增 `docs/体积构成分析.md`（YB EXE 约 56.6% 为内置素材资产）。
- **发布脚本收口**：`tools/release.py --publish` 增加构建前源码备份轮换（保留两代）、桌面旧版 EXE 自动清理、GitHub Release 后通过临时 SSH clone + Git LFS 同步仓库根 `YIERBUBU.exe` 与中英文 README。
- 新增 `tests/test_v129.py` 与版本一致性测试；性能基线刷新（导入 0.577s / 峰值 16.2 MB / 源码 37,468 行，pet_window 9,158 行）；全量 320+ 项测试通过。

## v1.28.0（2026-12-20）

### 静默异常清零、自检扩容与工程闸门

- 关键链路裸静默异常清零：`pet_window.py`、`chat_window.py`、`redice_pet.py`、`input_scene.py`、`render_source.py`、`classic_rig.py`、`redice_runtime.py`、`petrig/keyboard.py` 共 420 处宽口径静默分支全部处理——其中 419 处改为先调用 `_soft_error(位置, 异常)` 写入 `data/soft_error.log`（同位置每分钟限流 6 条）再执行原逻辑，另 1 处 `_soft_error` 包装自身的 try/except 收敛为直接调用；`tools/audit_exceptions.py --check` 由返回 1 转为返回 0。
- 静默异常审计设为发布硬闸门：`tools/release.py` 的审计阶段改用 `audit_exceptions.py --check`，关键链路再出现裸静默直接终止发布；另留 `--skip-audit` 仅作应急。
- 自检 46 → 56 项：新增 `stage_response`（独立键与舞台命令只写该键）、`stage-exit-bridge`（request_exit / 兜底截止 / stop 清理）、`stage-ui-clean`（遗留 exitRequest 清理且保留 scale 等字段）、`cursor-gaze`（前端构件含 cursor_gaze/exitRequest，Python 视线目标限幅）、`chat-input`（输入栏可见与停止生成恢复）、`chat-controls`（导出 JSON、导入去重、清空）、`memory-keys`（方向键选牌与空格翻牌）、`pool-keys`（键盘调角度力度与出杆）、`game-bindings`（四款游戏键盘绑定与起跳）、`exit-chain`（舞台桥与 mixin 在位）。
- `pet_window.py` 把启动舞台前的遗留 exitRequest 清理抽成 `_clear_stale_stage_ui()`，自检可直接验证。
- 修复偶发失败用例：`test_default_position_is_top_right_of_work_area` 固定窗口宽高并校验与 `window_placement.top_right` 的精确结果。
- `tools/backup_src.py`：docstring 改为原始字符串消除 `\s` 告警；备份轮换改按语义版本号排序，不再受目录修改时间影响。
- 清理项目根 `build/`、`dist/` 过期产物（`build/` 仅保留 `perf_baseline.json`）。
- 小游戏与游戏厅的 Tk 事件回调统一允许无参调用（`lambda e=None`），消除自检与运行时偶发的 `missing 1 required positional argument: 'e'` 回调报错。
- 文档回填：CHANGELOG、启动问题说明、架构说明补记 v1.27.0 的 `stage_response` 独立键、numpy 排除回退、自检日志改造。
- 新增 `tests/test_v128.py`；构建版本号同步为 1.28.0。

## v1.27.0（2026-12-19）

### 退出链路收口与工程化

- 退出链路独立成模块：`pet_window.py` 的退场与舞台收尾搬到 `pet_stage_host.py`（`StageHostMixin` / `GifGuardMixin`），方法名与调用点不变，`pet_window.py` 从 9,903 行降到 9,691 行。
- 四条退出路径（托盘、右键菜单、快捷键、舞台按钮）统一为「写 exitRequest → 舞台播蹬桌下班 → 宿主回收」；舞台 4.6 秒未退干净即强停，退出过程中经典窗不会被叫回前台。
- 关键链路补软异常日志：退出、舞台托管、舞台请求失败都会写进 `data/soft_error.log`（同位置每分钟限流 6 条），不再静默 pass。
- 新增 `tools/audit_exceptions.py`：按文件统计裸静默异常，`--check` 可拦截关键链路回归。
- 新增 `tools/release.py`：版本号同步、审计、全量测试、双版构建、自检、SHA256 与 gh 发布一条命令走完。
- 新增 `tools/perf_baseline.py`：记录导入耗时、内存峰值、EXE 与前端体积基线（当前 `import` 0.53s / 峰值 16.1MB / EXE 130.3MB）。
- 新增 `tools/backup_src.py`：备份排除 build/dist/node_modules/target，源码备份从 300MB+ 降到只留源码，仍保留两代。
- 补充记录（v1.28.0 回填）——舞台键鼠响应独立成配置键 `stage_response`（默认开）：Rust `stage_config` 先读它，宿主 `_poll_stage_commands` 写它，不再改写经典模式的 `enable_keyboard_visual`，修复「按键亮灯但一二布布不伸手」。
- 补充记录（v1.28.0 回填）——打包排除项回退 numpy、`optimize` 回退为 0：上一版误排除 numpy 导致 EXE 启动即 `ModuleNotFoundError: No module named 'numpy'`；恢复后两版 EXE 体积约 135 MB。
- 补充记录（v1.28.0 回填）——自检链路改造：`tools/release.py` 自检必须传 `--selftest-log`（240 秒超时、只认 `SELFTEST_RESULT=PASS`），`main.py` 写 `SELFTEST_BOOT` 与导入异常落盘，`selftest_exe.py` 输出完整 Tk 回溯并延长 gif-watchdog 窗口。
- 构建版本号同步为 1.27.0。

## v1.26.0（2026-12-19）

### 小游戏可玩性、聊天生成控制与舞台体验

- 小游戏键盘可玩：表情翻翻乐新增方向键选牌、空格/回车翻牌与画布内虚线光标；台球新增 ←/→ 调角度、↑/↓ 调力度、空格出杆，复用同一套瞄准线与力度条。
- 小游戏难度落到玩法：翻翻乐按难度切换翻错回盖时长（1.1s / 0.72s / 0.48s），简单难度开局亮牌 1.4 秒；台球袋口与瞄准辅助继续随难度变化。
- 聊天窗口补上生成控制：发送按钮在生成中变为「停止」，停止后本轮结果直接丢弃并立即恢复输入；标题栏新增「重新生成 / 导出 / 导入 / 清空」四个按钮，导出为带说话人与时间戳的 JSON，导入自动去重。
- 聊天错误提示改为可操作文案：额度不足、Key 无效、地址不可达、SSL/代理异常分别给出对应检查位置。
- 键鼠舞台新增视线跟随：`cursor_gaze` 命令采样系统光标位置，角色头部与视线平滑偏移，鼠标移到左上角就看左上角。
- 舞台退出统一走一条链路：宿主写 `exitRequest` → 舞台播蹬桌下班动画 → 宿主回收进程；托盘、右键菜单、快捷键、舞台按钮四条退出路径行为一致，退出中不会再被经典窗抢回前台。
- GIF 守卫改为「连续 3 次巡检未推进才重启 + 30 秒冷却」，减少正常播放时的无意义重启；日志区分「疑似停顿」与「守卫重启」。
- 数据目录名统一为 `BubuYier`，旧目录自动迁移；README/README_EN 与文档同步。
- 构建版本号同步为 1.26.0。

## v1.25.4（2026-12-19）

### 输入栏、按键投影与下班动画

- 修复聊天输入栏消失：输入栏与快捷栏改为底部先占位、消息区最后打包，高 DPI 缩放下不再被挤出窗口。
- 键鼠舞台接入按键投影：按下键帽在键盘下方投出同色投影，配色随键盘皮肤（实色 / 冰晶 / 霓虹）切换。
- 退出桌宠先播蹬桌下班动画（约 2.7 秒，期间屏蔽输入），动画结束再真正退出。
- 构建版本号同步为 1.25.4。

## v1.25.3（2026-12-19）

### 键鼠联动与人手修复

- 修复键鼠舞台矢量角色不伸手按键：舞台前端恢复压键姿态（左右手按键偏移与手掌贴键），键盘与鼠标都跟着动。
- 经典窗口互动的手部改用官方手臂素材合成，不再用丝带几何拼人手。
- 键鼠皮肤扩到 8 套键盘样式与 5 种鼠标外观，配色随角色切换。
- 构建版本号同步为 1.25.3。

## v1.25.0（2026-12-18）

### 六款小游戏与游戏厅

- 新增游戏厅与六款小游戏：叠叠甜点屋、跳一跳、表情翻翻乐、爱心台球、猜拳、猜数字。
- 小游戏统一暖色 UI、圆角结算面板、难度选择与最高分记录。
- 键鼠舞台设置页新增键盘/鼠标样式与配色、裁切取景与缩放。
- 构建版本号同步为 1.25.0。

## v1.24.0（2026-12-18）

### 矢量互动、渲染源与心情手账

- 新增 `classic_rig` 矢量角色渲染：头部、身体、手臂分层响应揉头、捏脸、点肚子等互动。
- 新增 `render_source` 渲染源状态机：GIF、矢量、键鼠联动三者切换不再互相打断。
- 新增 `input_scene` 键鼠联动场景与按键投影，经典窗口键鼠响应与舞台分离。
- 新增心情手账、每日任务与互动音效门控。
- 构建版本号同步为 1.24.0。

## v1.23.1（2026-12-17）

### 桌面端运行时修复

- 修复「关于页空白」：`pet_window` 补回模块级 `ui_kit` 引用，关于页可正常绘制；同时增加异常兜底，任何错误都会释放模态抓取并关掉半成品窗口，不再卡住主界面。
- 设置页「键鼠响应」总开关提到第一页最上方，经典桌宠 / 键鼠舞台 / 关闭三选一直接可见；右键菜单补回「经典键鼠」开关，和「键鼠舞台」分开显示。
- 设置页与关于页居中显示，不再固定弹在屏幕左上角；设置页构建失败时会自动释放模态并给出可点击的关闭按钮。
- 托盘图标增加资源管理器重启自愈（`TaskbarCreated`）和首次运行气泡提示；Windows 把图标折叠进 `^` 区域时也能按提示找到。
- 形象索引预扫提前到启动后 0.5 秒，缓存有效期延长到 5 分钟，减少首次打开设置页的卡顿。
- 构建版本号同步为 1.23.1。

## v1.23.0（2026-12-17）

### 键鼠换装与窗口稳定性

- 经典桌宠键鼠重做：8 套键盘样式、4 种鼠标外形、5 种鼠标表面、9 种配色，支持侧透、光效和滚轮方向刻度；键帽标签按宽度自动缩字，104 配列不再压字。
- 经典与舞台明确分开：设置页改为「经典桌宠 / 键鼠舞台 / 关闭」三选一，右键菜单与托盘都能单独开关经典键鼠。
- 键鼠舞台：霓虹侧透与霓虹光效改为半透明，键帽和底板补上柔和投影与顶沿高光；新增冰晶、樱花、果冻、金属等材质和更多色调。
- 舞台滚轮增加窗口内反馈与 ↑/↓ 刻度提示；经典滚轮加入方向、脉冲和环形光效。
- 设置页补全键鼠外观控件，保存后立即刷新；所有 Toplevel 默认使用暖色底，避免首帧闪白。
- 赞赏页重做：修复打开时缺少 `ui_kit` 引用导致的报错，改为渐变头图、圆角柔光卡片和圆角赞赏图；只保留「花朝 的赞赏码」，移除第三方赞助平台内容。
- 修复经典键盘淡入淡出时每帧重建 104 个键帽造成的卡顿，静态键帽改为整体位移。
- 构建版本号同步为 1.23.0。

## v1.22.2（2026-12-16）

### 窗口圆角与键鼠响应修复

- 设置、关于、赞赏、AI 训练中心、截图预览等二级页面统一改为无边框四角圆角窗；修正 Tk 全屏父窗导致“只有左上角圆”的 Win32 裁切问题，Win10 原生标题栏不再露方角。
- 无边框页面补回标题/头图拖动和右上角关闭键，设置页不再出现“关不掉、拖不动”的尴尬。
- 修复键鼠“无反应”：`keyboard_pause` 每次启动强制复位；键盘与鼠标各自独立门控，“键盘显示”单独开启时经典桌宠也会响应打字，不会再被未开启的舞台总开关静默拦截。
- 键盘与鼠标演出改为独立门控，鼠标联动不再被键盘开关连坐；Raw Input 在仅开鼠标时也会启动。
- 设置页主题文案明确为“保存后立即生效，无需重启”。
- 构建版本号同步为 1.22.2。

## v1.22.1（2026-12-16）

### 菜单与 README 回归

- 右键菜单把「🌷 花朝赞赏码」移到「关于」之后，只保留「退出」作为最后一个操作。
- README 回归桌宠介绍本身：先讲一二、布布和它们在桌面上的行为，再讲下载、快捷键、键鼠舞台与隐私。
- 赞赏码从页面中段移到 README 最末尾，只保留一张小图和一句说明，不再占据主要篇幅。
- 首屏横幅重做：去掉赞赏入口和版本变化标签，改成「双角色陪伴 / 真实互动 / 键鼠舞台 / AI 聊天」。
- 删除 README 中不再使用的赞赏弹窗截图 `assets/readme/appreciate_demo.png`。
- 构建版本号同步为 1.22.1，单元回归与双 EXE 自检通过。

## v1.22.0（2026-12-16）

### 赞赏页重做

- 完整移除所有外部赞助平台入口：链接、二维码、配置常量、关于页按钮和右键菜单文案都不再出现。
- 赞赏页改为单张 900×900 的「🌷 花朝 的赞赏码」完整插画，配一句谢谢；窗口比例、渐变头图和留白重新设计。
- 关于页的支持卡片同步精简，只保留「查看赞赏码」按钮。
- README 重新排版为图片优先结构：新版首屏、双角色卡、v1.22.0 变化、日常插画和单张赞赏码专区；删除全部外部赞助平台文案与二维码。
- 删除 `assets/appreciate_qr.png` 与旧赞赏页截图，重新生成 `assets/readme_banner.png` 和 `assets/readme/appreciate_demo.png`。
- 构建版本号同步为 1.22.0，单元回归与双 EXE 自检通过。

## v1.21.9（2026-12-16）

### 赞赏与文档

- 右键菜单和关于页新增赞赏入口，独立弹窗展示花朝赞赏画，并保留一个外部赞助平台快捷入口。
- 新增 `assets/appreciate_card.png`，由 1536×1536 原图压缩为 900×900，兼顾扫码清晰度与安装包体积。
- README 重新排版：新首屏、双角色卡、功能分区、三张日常插画、赞赏码专区和页尾角色图；版本徽章与下载入口同步 v1.21.9。
- 新增 `assets/readme/daily_01.jpg`–`daily_03.jpg` 与新版 `assets/readme_banner.png`，README 图片全部使用仓库内资源。
- 构建版本号同步为 1.21.9，PyInstaller 版本资源修正为 1.21.9。

## v1.21.8（2026-12-16）

### 品牌与窗口

- YB 分享版图标换成海边「一二比耶 + 布布大笑 + 头顶海鸥」插画，重新生成 `nono.ico / nono.icns / nono_1024.png`，EXE 图标资源实测生效。
- 桌宠主窗口继续保存 `pet_position`；键鼠舞台新增 `stage_ui.json` 的 `x/y` 坐标，拖动结束、关闭舞台、退出进程三个时机都会落盘，下次启动在可见的同一位置出现。
- 舞台保存坐标会校验当前显示器范围；换分辨率或副屏拔掉后，自动回到主屏左上角，不会停在屏幕外。

### 主题与关于页

- 皮肤切换改为实时换肤：`set_theme()` 返回旧调色板，新增 `retheme_all()` 递归替换已打开二级窗口的控件颜色、Canvas 图元和自绘按钮图片；设置页、聊天窗、关于页、插件卡片即时变色，不再提示重启。
- `PillButton / IconButton / RoundedFrame` 增加 `refresh_theme()`，胶囊按钮和圆角卡片重新绘制，避免只换背景不换按钮图片。
- 关于页新增独立外部赞助卡片：标题、说明、可点击链接和支持按钮，与作者、版权、项目地址分区排版。
- 新增外部赞助地址常量，关于页从配置读取，不在界面硬编码。

### 文档与发布

- README 重写为 v1.21.8 宣发版：新版横幅、版本/平台/许可徽章、下载表、功能表、快捷键、舞台说明、隐私说明、常见问题和「写在最后」支持区。
- 新增 `tools/make_readme_banner.py`，用海边原图生成 1280×640 的 README 横幅。
- 本地版与 YB 版构建为 1.21.8；单元回归 192 项通过，双 EXE 自检均 46/46。

## v1.21.7（2026-12-16）

### 舞台与经典互动

- 舞台“摸摸头/揉揉头”改为 1.65 秒连续抚摸：左右约 2.35 Hz、上下轻抬约 4.7 Hz，掌心位移、三道速度线和头部跟随倾斜同步，不再是一张静态手掌。
- 经典摸头改成矢量手掌，袖口、掌心、四指、拇指、掌纹和速度弧随节拍运动；保留爱心与长按摸头的困倦表现。
- 经典场景素材改为 GIF 优先、静态图兜底，同名/同关键词场景不再被 PNG 抢先匹配。

### 皮肤与页面布局

- 新增奶油、樱花、薄荷、雾蓝 4 套浅色皮肤；设置页外观页可选，新窗口立即生效，已打开窗口重启后完整换肤。
- 关于页 footer 固定在窗口底部，感谢文字、主页/项目地址和三个操作按钮不再被内容滚出下缘。
- 聊天快捷栏改为 3×2 居中布局，六项全部落在 380 宽窗口内，“陪我聊天”不再截断。
- 设置页、聊天页、关于页和插件卡片改用当前皮肤调色板；插件分隔线、开关、标签底色同步主题。

### 插件接口

- 新增 8 项接口体检：天气·腾讯、一言、今日诗词、百度热搜、网易点歌、QQ 点歌、塔罗、星座，支持一键检测、延迟与失败详情。
- 塔罗兼容 `data.items`；GD 搜索失败/503 时回退网易官方搜索。
- 最终实测 8/8 通过，最慢星座 621ms；GD 直链已从主界面体检链路移除，改为 QQ 曲库直检。

### 验收

- 前端 Vite、Tauri release、PyInstaller 本地版与 YB 版全部通过。
- 源码、本地 EXE、YB EXE 自检均 **46/46 PASS**；单元回归 **185 tests OK**。
- 本地 EXE 图标已确认替换为布布一二睡眠插画；双 EXE 版本资源均为 1.21.7。

## v1.21.6（2026-12-16）

### 键鼠舞台点击与拖动修复

- 移除舞台整窗 `-webkit-app-region: drag` 和 canvas 的 `data-tauri-drag-region`。系统拖拽区会吞掉真实左键、右键和 `contextmenu`，这是“桌宠点不到、右键没反应”的根因。
- 舞台改用指针手势状态机：右键立即弹菜单；左键拖头部触发揉头、拖脸颊触发捏脸；拖身体或键盘才移动窗口。
- 新增 Rust `stage_drag_begin/move/end` 手动拖动命令，用 Win32 光标坐标直接移动窗口，绕开透明无边框窗口里 `startDragging` 被 WebView 指针捕获吞掉的问题。
- 启动时强制隐藏菜单与设置窗，避免设置页以置顶状态盖住舞台、截走真实点击。设置窗仍为独立可拖动窗口，可移到舞台外任意位置，打开时继续自动避让舞台。
- 实机验证：置顶舞台真实右键事件到达 WebView，菜单正常弹出；拖键盘区域窗口按光标 1:1 移动；拖头部触发 `headRub` 且窗口不位移；设置窗从 `800,100` 拖到 `860,140`，不再被舞台区域框死。

### 验收

- 前端 `npm run build`、Tauri `cargo build --release` 通过。
- 源码、本地 EXE、YB EXE 自检均为 **46/46 PASS**；单元回归 **180 tests OK**。
- 非置顶常态复测：舞台不强制置顶时，真实右键事件序列 `pointerdown:2 / pointerup:2 / contextmenu:2`，菜单可见，设置窗保持隐藏；两个打包 EXE 内嵌舞台壳 SHA-256 均与源码新壳一致。

## v1.21.5（2026-12-16）

### 键鼠舞台独立菜单与设置窗

- 右键菜单和舞台设置从舞台 WebView 内的浮层改成两个独立 Tauri 窗口：菜单 318 宽、设置 560×700，均为透明无边框、置顶、不进任务栏，可自由拖到舞台窗口之外，不再被 600×500 舞台裁切。
- 设置页自动避让舞台：打开时若记忆位置与舞台重叠，会自动移到舞台右侧；右侧放不下再移到左侧，保证桌宠和键盘始终可预览。用户已拖到舞台外时保持原位置。
- 菜单跟随右键坐标弹出，失焦或 Esc 自动收起；设置页记住上次位置，Esc 与关闭按钮只隐藏，不改舞台状态。
- 两个面板与舞台走独立事件桥：角色、键鼠配列/反向、响应、窗口穿透、游戏模式、尺寸、皮肤、鼠标外观、互动、退出都能双向同步；设置页调尺寸只改舞台，不会再把自己缩小。

### 菜单与设置页 UI

- 菜单头像由熊猫 emoji 换成用户提供的睡床双角色插画，标题“布布一二 / 键鼠舞台·互动菜单”，补上舞台状态胶囊、分组小标题和右侧开关状态。
- “吃喝玩乐”改为动态子菜单：泡面、鸡腿、热茶、奶茶、揉脸、伸懒腰、口哨、摸头、补妆（仅一二）、抠鼻屎（仅布布），按角色过滤。
- 尺寸缩放提供 6 档固定值、20%–150% 滑杆、20%–150% 数字直填三种方式；数字越界或空值会回弹到有效值。
- 设置页三 Tab：舞台（开关、响应、反向、穿透、游戏模式、配列、尺寸）、键盘（11 套皮肤、上传背景、样式、裁剪）、鼠标（外观、配色）；顶部常驻角色切换与状态胶囊。
- 菜单背景改为不透明奶油底，避免桌面图标透过面板影响阅读；面板内容超出一屏时滚动，圆角与投影保持一致。

### 清晰度与默认行为

- 键帽、鼠标、角色继续按 2× 超采样绘制，20%–150% 缩放下文字和轮廓不糊。
- 桌宠主窗默认桌面层（`alwaysOnTop=false`），启动默认经典窗口；键鼠舞台和键鼠响应默认关闭，菜单/设置仅在使用时置顶。
- 主窗启动不抢焦点，面板关闭只隐藏；退出桌宠仍走原清理链路，避免残留 WebView2 进程。

### 验收

- 单元回归 **180 tests OK**；源码、本地 EXE 内置自检均 **46/46 PASS**。
- WebView2 实机验证：右键菜单头像加载睡床图；设置窗打开在舞台右侧（舞台 `40,60–640,560`，设置 `651,60–1211,760`）；设置页调 100% 时舞台变为 600×500、设置保持 560×700；角色切换、互动、穿透、游戏模式均跨窗口生效。
- 本地 `布布一二桌宠_v1.21.5.exe` 已将舞台壳与 `WebView2Loader.dll` 打进 `_MEIPASS`，从桌面单文件启动舞台验证通过。

## v1.21.4（2026-12-16）

### 键鼠舞台设置页与清晰度

- 设置页改为可拖动面板：拖标题栏移动、双击标题收起、右上“预览”按钮一键收成标题条，桌宠与键盘随时可见；面板打开时会夹在当前舞台窗口内，不再整块盖住 600×500 舞台。
- 修复键帽、鼠标与角色发虚：画布按 `devicePixelRatio` 做 2× 超采样（最高 3×）分配物理像素，CSS 仍按窗口铺满，缩放后文字与键帽边缘保持清晰。
- 舞台右键菜单重做：品牌头、分区标题、图标列、两行文案与状态胶囊；二级菜单统一为内联卡片，超出一屏自动滚动。

### 尺寸缩放

- 新增 20% / 35% / 50% / 75% / 100% / 150% 固定档、20%–150% 滑杆、20%–150% 数字直填三种方式，滑杆与数字输入 90ms 防抖，松手即落盘。
- 20% 等小尺寸下打开菜单/设置页会临时把舞台窗口抬到 70% 可读尺寸，关闭面板立即回到用户设定的百分比，不改变保存值。
- Rust 端 `clamp_scale` 同步放宽到 0.2–1.5，窗口按百分比居中缩放并夹在当前显示器内。

### 生态待机时间轴（经典 + 舞台）

- 短待机：闲置 25–45 秒、35% 概率触发，3 分钟冷却；喝热茶、喝珍珠奶茶、揉脸、伸懒腰、吹口哨、补妆（仅一二）、抠鼻屎（仅布布），吹口哨权重为其他单项的一半。
- 长待机：连续无操作满 2 分钟，转椅摸鱼与偷偷玩手机轮换；深夜 23:00–05:00 满 2 分钟、或任意时段满 8 分钟进入趴桌打盹，任意键鼠输入立即惊醒回工位。
- 暂停键鼠响应后仍保留待机演出；游戏模式下全部静默。
- 经典右键“互动 · 吃喝玩乐”补齐泡面、鸡腿、热茶、奶茶、揉脸、伸懒腰、口哨、补妆、抠鼻，能演的按角色专属和真实素材给，缺单人素材的项不显示空门；舞台互动仍为全量。

### 本地源码版图标

- 本地版改用用户提供的睡床插画作为应用图标：`assets/icons/local_source.png` 生成 `local.ico` / `local_1024.png`，同时用于 EXE 文件图标、主窗口与设置页/聊天窗、托盘。
- 本地版与 YB 图标分离：`APP_ICON_PATH` 按发行版选择 `local.ico` 或 `nono.ico`；YB 构建与现有发布包图标保持不变。

### 验收

- 前端 `vite build`（`dist/assets/index-D0TPItIC.js` 203.61 kB）、Rust `cargo build --release`、Python `py_compile` 通过。
- 单元回归 `188 passed, 5 subtests passed`；源码、本地 EXE、YB 内置自检均 **46/46 PASS**。
- 本地 `布布一二桌宠.exe`：119,337,961 B，SHA-256 `3471768A375176E730ED40946416A2904597DDE9A19EC4B3C1CD10AFDD93763C`。
- YB `YIERBUBU_v1.21.4.exe`：131,962,398 B，SHA-256 `8413F193732A9DE7F49F580A4DC837FCE1E4EAA49B9436B0E44A73A5DFA7A244`；干净虚拟环境构建，隐私扫描通过。

## v1.21.3（2026-12-16）

### 键鼠舞台右键菜单与默认体验

- 舞台右键菜单新增“互动 · 吃喝玩乐”二级菜单：吃泡面、吃鸡腿、喝热茶、喝珍珠奶茶、吹口哨、摸摸头，动画在舞台本地播放，不跨进程。
- 新增“键鼠响应”开关：关闭后只保留键鼠外观，键盘、鼠标移动和按键都不再驱动动作；与“键鼠舞台”总开关分开。
- 新增“窗口穿透”：开启后鼠标直接落到桌面，菜单无法再点回；全局恢复热键 `Ctrl+Alt+Shift+T` 由宿主 `RegisterHotKey` 注册，写入 `stage_ui.json` 后舞台 2 秒内回读解除穿透。
- 新增“游戏模式 · 全局勿打扰”：暂停键鼠响应、互动和提示气泡，适合全屏游戏与直播。
- 新增“尺寸缩放”：80% / 100% / 120% / 150% 循环，缩放后保持窗口居中并夹在当前显示器内。
- 舞台与经典宿主改用命令文件 `stage_command.json` 传递布局、反向、响应、游戏模式，宿主每 0.9 秒合并进同一份 `config.json`；舞台每 2 秒回读，设置页的配列/反向改动也会同步到舞台。
- 修复关闭舞台时旧命令覆盖总开关的问题：`close_stage` 先清理待消费命令，再把 `enable_keyboard_link` 落盘为 `false`。
- 修复经典右键菜单在打开舞台后残留的问题：切换到舞台前主动收起纸卡菜单。

### 默认行为

- 桌宠全局默认桌面层（非置顶普通窗口），不再使用 `HWND_BOTTOM`，避免被桌面图标层吞掉而完全不可见。
- `enable_keyboard_link`、`enable_keyboard_visual`、`always_on_top` 默认全部关闭；旧配置通过一次性迁移 `defaults_migrated_1213` 升级。
- EXE / 源码启动默认进入经典窗口；需要键鼠舞台时再从设置或右键菜单打开。

### 舞台外观与设置衔接

- 键盘背景保留完整裁剪控制：左右/上下取景、100%–250% 缩放、平铺/铺满。
- 保留经典实色、冰晶透明、霓虹侧透三套键帽样式，以及鼠标样式 × 配色；透明侧透键帽与底光在舞台内实时渲染。
- 设置面板按 80% 缩放自适应宽高，右键菜单超出一屏时自动滚动；二级菜单改为内联卡片，避免覆盖后续菜单项。
- 自检与回归：前端 `npm run build`、Rust `cargo build --release`、Python `py_compile` 通过；单元测试 **188 项 + 5 子测试**全通过；YB v1.21.3 内置自检 **46/46 通过**；源码宿主实机验证菜单、互动动画、舞台关闭回经典、穿透热键恢复与默认层级。

## v1.21.2（2026-12-16）

### 修复单文件退出临时目录警告

- 从托盘/右键“退出桌宠”时，如果键鼠舞台仍在运行，先停止舞台进程并等待其与 WebView2 子进程释放句柄，再清理 LhmBridge、退出 `_MEI` 解包目录。
- `RedIcePet.stop()` 在 `taskkill /T /F` 后显式 `wait(3s)`，并额外留 350ms 给句柄释放，避免 PyInstaller 单文件在退出时弹 “Failed to remove temporary directory”。
- 正常关闭舞台仍走原恢复链路；本次只调整整个桌宠退出时的清理顺序，不改变舞台开关行为。

## v1.21.1（2026-12-15）

### 一个桌宠，两个发行形态

- **键鼠舞台并入桌宠本体**：默认入口始终先启动经典宿主，设置、插件、聊天、小游戏、素材库和托盘都由同一个主程序承载；`enable_keyboard_link` 打开时宿主隐藏自己、把键鼠舞台托管到桌面，关闭后立即恢复经典桌宠。
- 键鼠舞台在设置栏新增独立区块：总开关、键盘配列（60/87/98/104/108）、键鼠反向、功能说明；与经典设置页共用同一份 `config.json`，舞台每 2 秒回读，改完即生效。
- 右键菜单与托盘菜单的“键鼠响应”统一改为“键鼠舞台：开启/关闭”，作用于同一个总开关，不再有第二套暂停状态。
- 舞台右键新增“键鼠舞台”开关与“退出桌宠”区分：关闭舞台只回经典宿主，退出桌宠才结束整个进程。
- 舞台内键帽样式、10 张背景、平铺/铺满、裁剪位置与缩放、鼠标样式 × 配色全部保留；新增 60 配列的键位映射与鼠标停靠位置。
- 舞台关闭/被强杀/Alt+F4 都会把总开关落盘为关闭并恢复经典宿主；恢复时重新显示并抬升置顶，避免窗口只留标题不见内容。
- 清理项目目录：移除旧 PyInstaller `build/`、`dist/`、`music_cache/`、`node_modules/`、Tauri `target/`、调试截图与临时日志；保留运行必需的 `assets/`、`data/`、`redice_web/dist/`、Tauri 小壳与插件。
- 自检模式与舞台隔离：`BUBU_SELFTEST` 下不自动拉起舞台，经典窗口保持可见可移动；恢复温度探针运行依赖后，源码版与 YB 内置自检均为 46/46。
- 本地源码版与 YB 分享版继续共用功能代码，只在 `APP_EDITION / APP_PORTABLE / APP_DATA_DIR_NAME` 和发行形态上区分；YB 仍为单文件，内嵌 Tauri 小壳与 WebView2Loader。
- 公开仓库不包含本机路径、用户名、QQ 临时文件、机器 ID 或个人配置。

## v1.21.0（2026-12-15）

### 键盘皮肤 2.0 + 鼠标外观

> 公开序列从 v1.20.1 直接进入 v1.21.0。此前本地 v1.22.0 / v1.23.0 是未发布的内部构建，内容并入本版。

- 键盘背景从“只能上下取景”升级为完整裁切控制：左右裁切、上下裁切、100%–250% 缩放，平铺 / 铺满两种显示方式。
- 平铺会按键盘高度等比缩放后横向重复，尽量保留双主角完整；铺满用焦点定位取景，不再粗暴裁成色块。
- 新增三套键盘样式：经典实色、冰晶透明（磨砂玻璃键帽 + 透视 + 白描边）、霓虹侧透（暗色底板 + 透光键帽 + 粉/橙底光 + 底边灯带）。
- 新增鼠标样式 × 配色：经典磨砂、半透冰感、霓虹光效；一二粉、布布青、奶咖、焦糖，支持跟随角色自动切换。
- 设置页新增完整的键盘样式、显示方式、裁剪滑杆、鼠标样式与配色控件；所有参数持久化到 `redice.look`。
- 皮肤实验室预览升级为 1100×780，补右上角关闭按钮，新增样式 / 裁剪 / 鼠标控制区，供独立验收。
- Tauri 2 键鼠舞台取代 Electron 运行时：600×500 透明、无边框、置顶、跳过任务栏；Rust Raw Input 采集真实键鼠。
- YB 单文件内嵌 `redice_tauri.exe` 与 `WebView2Loader.dll`，无需再下载 158MB 运行时。
- 隐私：自定义背景只在本机压缩并存入 WebView 配置，不上传；公开仓库不包含用户图片、本机路径或配置。
- 验收：前端 TypeScript 构建通过；预览与正式舞台编译通过；YB v1.21.0 内置自检 46/46 通过；GitHub Release 已发布。

## v1.23.0（2026-12-15，内部未发布）

### Tauri 2 小壳替换 Electron

- 新增 `redice_tauri/`：600×500 透明、无边框、置顶、跳过任务栏的 Tauri 2.12.7 舞台，前端仍为 vendor 的 RedIce Canvas 源码。
- Rust Raw Input 采集真实键鼠，经 `pet-input` 事件推给前端；按键、鼠标移动、左/右/中键、Reset 均已接入。
- 体积从 158.5MB 的 Electron 运行时降到约 3.6MB（`redice_tauri.exe` 约 3.4MB + `WebView2Loader.dll` 约 0.16MB）。
- `redice_pet.py` 改为 Tauri 优先，依次查找 `REDICE_TAURI`、`_MEIPASS/redice_tauri`、项目内、target、`redice_runtime`；找不到才回退 Electron。
- `main.py` 的 frozen 默认分支改为 Tauri 或 Electron 运行时任一存在即进 RedIce，否则回退经典版。
- `tools/build_yb.py` 与 `yb_template.spec` 把 `redice_tauri.exe` 与 `WebView2Loader.dll` 内嵌进 YB 的 `_MEIPASS`；YB 单文件无需下载运行时即可默认进入键鼠舞台。
- 新增 `REDICE_SELFTEST` 舞台自检：触发 `KeyP`、鼠标移动/左键，`REDICE_SELFTEST=quit` 触发 `Ctrl+Alt+Q` 退出；均已实测。
- YB v1.23.0 已实测：宿主拉起 `redice_tauri` 子进程、透明舞台完整显示、内置自检 46/46；体积仅比 v1.22.0 增加约 1.6MB。
- 真实物理键盘/鼠标的 Raw Input 仍需本机实敲验收；`keybd_event` 注入不会被 Raw Input 捕获。
- WebView2 Runtime 依赖系统自带版本；缺失时舞台无窗口，需要安装。
- 本轮为**本地开发构建，暂未上传 GitHub**；Tag/Release 仍停留在 v1.20.1。

## v1.22.0（2026-12-15）

### RedIce 键鼠舞台（源码默认 / YB 自适应）

- 采纳用户指令：不再手绘/生成假手臂，直接 vendor RedIce007/YIERBUBU 的 MIT 源码与矢量绘制。
- 新增 `redice_web/`：Vite + TypeScript，`vendor/redice/src/` 逐字保留 36 个上游源码；`src/main.ts` 只做状态适配。
- 新增 `redice_pet.py`：Electron 透明无边框置顶窗口 + `GlobalInputHook` 全局键鼠采集 + `redice_web/.runtime/state.json` 30fps 状态桥。
- 实际效果：A/P 等真实按键时双臂从肩部连续伸到键帽，手掌落在键帽上并下压；鼠标左/右/中键与滚轮驱动握鼠爪；`Ctrl+Alt+B` 切换一二/布布。
- **源码默认入口已切换**：`pyw -3.12 main.py` / `启动桌宠.bat` 直接启动 RedIce 舞台；旧的完整 Tkinter 桌宠用 `pyw -3.12 main.py --classic` 保留。
- 新增单实例保护：RedIce 舞台与经典版共用互斥量，避免双开抢热键。
- **YB 适配形式改为“小前端 + 可选运行时”**：主 EXE 只带 40KB Canvas 前端与 Python 桥，不再内塞 Electron；约 158MB 的 `redice_runtime_win64.zip` 作为 Release 附件单独发布。
- **YB 自适应启动**：检测到已安装运行时、EXE 同级或用户目录的 `redice_runtime_win64.zip` 时默认 RedIce（zip 首次启动自动解压）；没有时自动回退经典完整桌宠；显式 `--redice` 会提示下载。
- 新增 `redice_runtime.py`：按优先级查找环境变量、用户目录、EXE 同级目录和源码 `node_modules`，支持 zip 安全解压、SHA256 sidecar 校验与下载。
- 新增 `tools/build_redice_runtime.py`：从 `node_modules/electron/dist` 生成运行时 zip 与 `.sha256`，供 GitHub Release 上传。
- 许可：vendor 源码 MIT（Copyright (c) 2026 RedIce007），未修改；项目整体仍 GPL-3.0，详见 `THIRD_PARTY_LICENSES.md`。
- 本轮已重打包 YB v1.22.0；未上传 GitHub。

## v1.21.0（2026-12-15）

### 键鼠舞台 M0（本地实验）

- 新增 `petrig/` 矢量舞台：角色、87 键键盘、鼠标全部用 Pillow 路径绘制，按 2 倍超采样后缩放，不再依赖整张角色图 + 键盘贴图。
- 角色拆成头、耳、眼、嘴、腮红、躯干、上臂、前臂、手掌、脚掌等可独立驱动的部件；手掌从肩部经肘部落到真实键帽/鼠标按键上。
- 87 配列支持 A/S/D 与鼠标左键：按键时对应手移到键帽、键帽下沉并出现按键环；鼠标按下时左手绕到鼠标握持点，右手继续留在主键区。
- 揉头/捏脸使用矢量命中区域和头部 transform，不靠 GIF 换图；脸颊外凸、嘴形拉长、眼睛眯起同步变化。
- **M0 预览已停用**：首版矢量角色与原画不符，`--rig-preview` 已在 EXE 中关闭，只弹说明框；源码保留给后续原画拆件重做。
- 当前是 **模型校正试验**，原画底图已替换手绘头身，但手臂仍不成立，未接入 `pet_window.py`，不作为成品。
- **验收否决记录**：用户明确否决首版矢量 M0（“做的非常丑，已经不是布布和一二的模型了”）。已撤掉手绘头身，改用 `一二_正面坐.png` / `布布_正面坐.png` 原图 1:1 做底图；但在原画上外接键盘手臂仍读成白棍/背带，因此停止继续堆功能，`--rig-preview` 入口同步停用。

### YB 分享版修复

- **素材库缺失**：YB 首次启动不再只建空目录，而是把内置 `表情包库`、`插画库` 灌入 `%APPDATA%\NoNoYier\素材库`，设置页形象选择可直接看到并使用；写入 `.seeded_v1` 标记，之后用户增删素材不会被反复覆盖。
- **退出弹 “Failed to remove temporary directory”**：`LhmBridge` 不再从 onefile 的 `_MEI` 里直接运行；优先用 EXE 同级 `tools`，没有就把 `_MEIPASS/tools/LibreHardwareMonitor` 复制到 `%APPDATA%\BubuYier\tools` 再启动，退出时不再占住 `_MEI`。
- 关于页致谢仍只保留「感谢二创作者和开源资料贡献者」，不点名具体作者或仓库。
- 本轮为**本地开发构建，暂未上传 GitHub**；Tag/Release 仍停留在 v1.20.1。

### 构建

- 源码 `APP_VERSION=1.21.0`；完整单元测试与 `--selftest` 结果见 `docs/最终检查.md`。
- `布布一二桌宠.exe`：117,415,640 B，SHA-256 `AC97CCE46873C9373DE3605051E6690F5733D81D45BE116095190F22390230F3`，`--selftest` 46/46 PASS。
- `YIERBUBU.exe`（YB）：123,996,001 B，SHA-256 `D7006CC5ECCA528F8E20192E042E807D44F89BDE2EF504DC82874983E57F2F6F`，`--selftest` 46/46 PASS，`gpu=…(lhm)`。

## v1.20.1（2026-12-15）

### 修复：顶部字幕/悬空道具跟着头飞

- 实拍素材上揉头时，画面顶部的“吃我一锤”字幕和悬空锤子会被矩形 ROI 一起推走。新增 alpha 连通域 `_subject_mask`：只保留有像素连到画面下部的主体，字幕、浮空道具等不参与头/脸形变。
- 连通域在缩小 3 倍后用最近邻判断，避免抗锯齿把字幕与头顶连成一块；找不到主体时自动退回全图，不会让形变整体失效。
- 头部权重去掉远端固定 0.10 拖拽量，改为纯高斯衰减；头心保持完整跟随，画面边缘的字幕/道具几乎不动。
- 新增 1 项字幕/道具隔离回归测试；完整单元测试 **180 项**通过。
- 源码、内置自检均 **46/46** 通过；本地 `布布一二桌宠.exe`（117,362,710 B，SHA-256 `8e7a9411…de6d80`）与 YB `YIERBUBU.exe`（123,941,808 B，SHA-256 `a6b0ef07…ae658`）均重建为 1.20.1。

## v1.20.0（2026-12-15）

### 桌宠本体：局部软体与互动手感

- 身体层改为**局部 ROI 反向采样**：头/脸只处理 0.64 高度的区域，ROI 外像素逐点保留；300×300 素材上头部位移约 27ms/帧、脸颊约 10.7ms/帧，旧版分别约 37/38ms。
- 揉头增加纵向闸门、小角度绕头心旋转和 10px 边缘羽化：下巴以上跟随，脖子/肩膀收住，避免手臂残影和硬切接缝。
- 捏脸增加局部鼓包/压扁：向外拉鼓起、向内推压扁，左右脸独立计算。
- 触摸上限随素材尺寸走：头 ±10% 宽 / ±4.5% 高，脸颊 ±7.2% 宽 / ±2.5% 高；弹簧按真实 dt 推进（ω=14、ζ=0.34）。
- 接触点改为角色图内 0~1 坐标，爪子/手指落在真实皮肤上并随头部位移；捏脸改为两根圆指夹住脸颊。

### 键鼠：手部弹簧与输入状态机

- 手部从指数逼近改为欠阻尼弹簧（ω=16、ζ=0.42），换键先抬爪再落键，减少动态模式退回指数逼近。
- 同一只手多键时按“最近按下”优先，长按旧键不再抢走刚敲下的新键。
- 鼠标握持点按左/右/中键分别定位，反向键鼠时随鼠标转 180°。
- 键鼠重绘调度改为 10/16/24/33/50ms 自适应，轻载约 60fps，重载自动降频。
- 新增 9 项 v1.20.0 回归测试；完整单元测试 **179 项**通过。
- 源码与 EXE 内置自检均 **46 项**通过；本地 `布布一二桌宠.exe`（117,360,056 B，SHA-256 `ae7d5a24…289dac`）与 YB `YIERBUBU.exe`（123,939,476 B，SHA-256 `769a727d…60d18f1`）均重建为 1.20.0。

## v1.19.1（2026-12-15）

### 修复退出时 “Failed to remove temporary directory”

- 现象：关闭桌宠后偶发黄色警告，提示 `Failed to remove temporary directory: <Temp>\_MEI...`。
- 根因：退出过程中温度插件仍可能再拉起 `LhmBridge`，或上一次运行留下的 `LhmBridge` 孤儿仍占着 `_MEI` 解包目录；PyInstaller 因此删不掉临时目录。
- `temp_probe` 增加退出闸门 `_SHUTDOWN`：退出开始后 `_ensure_serve()`、`read_temps()`、单次读取全部拒绝再启动新桥。
- `_stop_serve()` 现在 terminate/kill 后**无条件**再执行 `taskkill /T /F`，不再依赖 `poll()` 的瞬时结果。
- 新增 `_clean_orphan_bridges()`：退出前精准清掉“父进程已消失或父进程就是当前进程”的 `LhmBridge`；另一个仍在运行的版本有活父进程，不会被误杀。
- 新增 2 项清理回归测试；完整单元测试 **170 项**通过。

### 构建

- 本地 `布布一二桌宠.exe`：`117,468,029 B`，SHA-256 `f3c3e2e25cf2112f545aa61e41c8071e13a12a982d232f20a117576b3fbc503d`，`--selftest` 46/46 PASS。
- YB `YIERBUBU.exe`：`124,046,660 B`，SHA-256 `8eac163ee2602adf5fffbf4188f5b3c890b13f3788be729e0f2cb9561a8736b7`，`--selftest` 46/46 PASS。
- 退出自检验证：自检结束后不再新增 `LhmBridge`，临时 `_MEI` 目录自动消失，无警告。

## v1.19.0（2026-12-15）

### 键鼠表现升级

- Raw Input 鼠标移动 16ms 合并投递，减少高频事件把主线程压满。
- 全局视线跟随、鼠标握持手跟手，鼠标与键盘同时出现时按位置自动切换正反向。
- LMB/RMB/MMB 波纹、星芒、徽章反馈；键帽浮空投影、反向键鼠整体旋转。
- 打字与按键层继续使用 200+ 键位布局，兼容中文输入法和游戏按键。

### 素材库与功能修复

- YB 冻结版新增外置素材库 `%APPDATA%\NoNoYier\素材库`，结构为 `表情包库\动态\{一二,布布,双只}`、`表情包库\静态\{一二,布布,双只}`、`插画库`，并写 `使用说明.txt`。
- 设置 → 外观 → 形象选择新增「打开素材库文件夹」与「刷新素材库」；右键菜单与原生兜底菜单新增「🎨 素材库」，不依赖设置页滚动。
- `fetch_latest()` 遇到 GitHub API 403、限流或网络错误时，改读 releases/latest 网页跳转解析版本，不再直接写 error。

### 关于页

- 只保留通用致谢「感谢二创作者和开源资料贡献者」，不点名具体作者或仓库。
- `THIRD_PARTY_LICENSES.md` 继续保留 MIT 版权与许可全文，作为许可合规文本。

### 构建与发布

- 本地 `布布一二桌宠.exe`：`117,466,099 B`，SHA-256 `826f9ef69ee313bb9c7d6ff9d64d19502ac80ffbc822605475114ead1ba8b78a`，`--selftest` 46/46 PASS。
- YB `YIERBUBU.exe`：`124,045,525 B`，SHA-256 `b5117702af93e551c9d08e2e21e867994535481cd05bd55c463d5a729272ba78`，`--selftest` 46/46 PASS。
- 源码单元测试 **168 项通过**，`compileall` 通过。
- GitHub Release `v1.19.0` 发布新包；`v1.18.0`、`v1.17.0` 按规则保留。

## v1.18.0 热修（2026-12-14，未改版本号，仅替换发布包）

### 合并的键鼠表现升级

- YB 热修包同时包含源码 `v1.19.0` 的键鼠改动：Raw Input 鼠标移动 16ms 合并投递、全局视线跟随、鼠标握持手跟手、LMB/RMB/MMB 波纹星芒徽章、反向键鼠整体旋转、键帽浮空投影。
- 本地 `布布一二桌宠.exe` 单独重建为 `1.19.0`；YB 仍为 `1.18.0`，一个包同时交付两类改动，不另发 1.19.0 YB 包。

### 素材库外置

- 新增 `_prepare_user_assets()`：YB 冻结版在 EXE 同级没有 `assets` 时，于 `%APPDATA%\NoNoYier\素材库` 建好可编辑目录；结构为 `表情包库\动态\{一二,布布,双只}`、`表情包库\静态\{一二,布布,双只}`、`插画库`，并写 `使用说明.txt`。
- `_USER_ASSETS_DIR` 在 YB 正常启动时指向该外置目录；用户把新 GIF/PNG 放进对应分类后，通过设置页刷新即可被形象选择读取。
- 设置 → 外观 → 形象选择新增 **「打开素材库文件夹」** 与 **「刷新素材库」**；前者用系统默认方式打开目录，后者调用 `clear_skin_cache()` 并重扫形象库。
- 右键菜单与原生兜底菜单新增 **「🎨 素材库」**，可直接打开目录或刷新；不依赖设置页滚动。
- 新增 `_open_assets_library()` / `_refresh_assets_library()`：打开目录并气泡提示路径；刷新后清缓存并立即随机换一张形象，刚放进素材库的图马上可验证。

### 更新检查兜底

- `fetch_latest()` 保留 GitHub API 主路径；遇到 403、限流或网络错误时，改读 `https://github.com/huazhao698/YIERBUBU/releases/latest` 的网页跳转，解析最终 tag，不再因为 API 限流把状态写成 `error`。

### 构建与发布

- `tools/build_yb.py` 支持 `BUBU_BUILD_VERSION` 环境变量，可在不改源码 `APP_VERSION` 的前提下构建指定版本；本次以 `1.18.0` 打包，同时同步 Windows 文件版本资源。
- 本地 `布布一二桌宠.exe` 重建为 `1.19.0`：`117,466,715 B`，SHA-256 `a834990621794825a40b456adf045b8ef45a8ed62db5cea110c1b05905aa037c`，`--selftest` 46/46 PASS。
- YB 新包 `124,045,369 B`，SHA-256 `f7cbaeb75115775f6bf51509e7b76a6925fee4310259400242f84e20f3dc8fc0`；`--selftest` 46/46 PASS，日志首行版本 `1.18.0`。
- GitHub Release `v1.18.0` 的 `YIERBUBU.exe` 附件已用 `gh release upload --clobber` 替换，digest 与本地一致。
- 源码完整单元测试 **168 项通过**；源码版本仍为 `1.19.0`，本轮不发布 1.19.0。

## v1.18.0（2026-12-14）

### 动画与卡死稳定性

- 定位“启动后 GIF 不播、切换形象也不播”的结构性原因：`_breath_tick` / `_gif_only_tick` 在 `_gif_advance()` 或 `_redraw()` 抛异常时，会在排下一次定时器之前退出，节拍永久停住。
- 两个节拍改为 `try/except/finally`：本轮失败也一定排下一拍；异常时退避到 400ms，避免每 40ms 刷同一错误。
- 新增 2 秒 GIF 守卫 `_gif_guard_tick()`：多帧、可见、非帧演出且 2 秒未推进时，取消旧节拍、重启 `_start_breath_loop()` 并强制补一帧。
- 节拍异常写 `data/gif_watchdog.log`，60 秒节流，单文件 64 KB 轮转。
- 新增 `tk_safe.py` 的 `SafeAfterMixin`：工作线程 `after()` 只投递到 `ui_dispatch`；主线程定时器登记 ID，窗口销毁时 `cancel_all_after()`。
- `PetWindow`、`PetCanvas`、`SettingsDialog`、`ChatWindow` 接入统一 after 台账；`SettingsDialog` 自动定位 worker 改为 `ui_dispatch.post`。
- `ui_dispatch` 队列加 5000 条上限，满时丢弃最旧任务并计数；新增 `queue_depth()`、`dropped_count()` 与退出 `shutdown()`。
- 稳定性看门狗新增 3 秒软卡顿栈记录；12 秒完整栈逻辑保留。
- `plugins._read_temps()` 温度日志改为追加写 + 64 KB 轮转，不再每 12 秒整文件读改写。
- `main._clean_orphan_bridge()` 改为按 Toolhelp 父进程判断：父进程还活着就不动，父进程消失才按 PID 清理，支持本地版/YB 版并行。

### GIF 缓存

- GIF 缓存键加入源文件 `st_mtime_ns` 与 `st_size`，同路径素材替换后不会继续播旧缓存。
- 缓存上限保持 6 组，另加 800 万像素预算；写入时计算帧像素，超预算从最旧开始淘汰，优先释放大 GIF。

### AI 上下文与长期记忆

- `config.py` 默认：`ai_max_history=16`、`ai_history_budget=6000`、`ai_message_max_chars=600`、`ai_max_tokens=300`。
- 旧配置若仍是历史默认 10 轮/120 字，且没有 `ai_history_budget`，首次加载时自动迁移到 16/600/6000；用户自定义过的轮数不动。
- 迁移补齐边界：即使用户把轮数改成过 6 轮，只要单条仍是旧默认 120 字，也把单条放宽到 600 字；轮数保持 6，不覆盖用户选择（新增回归测试）。
- `_trim_history()` 最新一轮用户消息不再执行 `[:per_msg]`，长问题完整进入上下文；旧消息上限放宽到 600 字，历史预算从 3000 提到 6000。
- `_build_system()` 的本轮焦点从 180 字放宽到 400 字，保留“用户这轮到底在问什么”。
- 长期记忆卡改为 12 条 × 60 字，去空行/去重；设置页说明与文本框同步（6 行，保存上限 1200 字）。
- `_build_system_compact()` 补长期记忆、知识库与全局规则；OIAPI 正文尾部保留 2000 字、system 1200 字、焦点 400 字；实测 OIAPI 返回 `code=1`。
- 设置页短期记忆默认值/保存范围改为 16 轮、600 字，并保存 `ai_history_budget=6000`。

### 自检、文档与发布

- `selftest_exe.py` 新增 `gif-playback`（真实 3 帧 GIF 解帧 + 帧序号推进 + 节拍存活）与 `gif-watchdog`（手动断链后守卫重启）两项，自检 44 → 46 项。
- 新增 3 项上下文测试：最新用户消息不截断、长期记忆 12 条/60 字/去重、旧默认 120 字迁移但保留自定义轮数；完整单元测试 162 → 165 项。
- 最终本地 EXE 连续运行 30 分钟：工作集 88.4 → 93.3 MB，句柄 696 → 696，`gif_watchdog.log` 不增长，`hang.log` 不存在；本地版与 YB 版并行 18 秒各起 1 个 `LhmBridge`，互不误杀。
- 同步 README、CHANGELOG、`docs/启动问题说明.md`、`docs/架构说明.md`、`docs/接口源清单.md`、`docs/最终检查.md`、`data_default/config.json`、两个版本资源文件。
- 本地源码版仍是 YB 的去重/去隐私自用版，不下载 YB 更新包；只有 YB 版消费 GitHub Releases。

## v1.17.0（2026-12-14）

### 桌宠仓库与双版本边界

- 新增仓库常量：`APP_REPO_OWNER`、`APP_REPO_NAME`、`APP_REPO_SLUG`、`APP_REPO_URL`；唯一公开仓库固定为 `https://github.com/huazhao698/YIERBUBU`。
- 新增 `is_yb_edition()` / `supports_repo_update()`：只有 `APP_EDITION="YB"` 且 Windows 平台才启用更新通道。
- 本地源码版 `APP_PORTABLE=True`、数据目录 `BubuYier`；YB 分享版 `APP_PORTABLE=False`、数据目录 `NoNoYier`，两版继续使用不同单实例锁，可同时运行。
- 本地源码版不请求 GitHub Releases、不弹更新、不提供“下载最新版”；`update_check.fetch_latest()` 在本地版直接拒绝，避免误触网络请求。
- YB 分享版才检查 Releases；`update_check.platform_supported()` 同时校验版本与平台。

### 右键菜单、托盘菜单与设置页

- 右键自绘菜单在「小游戏」与「关于」之间新增「桌宠仓库」级联；原生菜单兜底同步增加。
- 托盘菜单新增 `ID_REPO=1009`、`ID_UPDATE=1010`，分别路由到打开仓库与手动检查更新。
- 设置页新增第 4 页「桌宠仓库」：
  - 本地源码版只显示版本、去重去隐私说明和仓库链接，不出现自动检查/气泡/下载按钮；
  - YB 版显示仓库地址、自动检查开关、气泡轻提示开关、当前/最新/上次检查状态，以及打开仓库、立即检查、下载最新版。
- `SettingsDialog(master, initial_tab=None)` 支持直接定位仓库页；`_open_settings(initial_tab=3)` 从菜单进入时直达该页。
- 关于页按版本显示「本地源码版 · 数据不上传」或「分享版 · 本地运行 · 数据不上传」；本地版隐藏“检查更新”按钮。

### 非打扰更新提示

- 自动检查每天最多一次；手动检查不受限。
- YB 气泡只在系统空闲 ≥60 秒、没有设置/关于/聊天窗、非游戏模式时出现；同一版本只提示一次。
- 排队超过 10 分钟仍不空闲时不再弹气泡，只保留菜单里的新版本状态，避免打断使用。
- 默认 `update_check_enabled=False`、`update_notify_bubble=False`；YB 构建时统一 patch 为 True，模板同步。

### 构建与质量

- `tools/build_yb.py` 增加 YB 边界校验：`APP_EDITION="YB"`、`APP_PORTABLE=False`、`APP_DATA_DIR_NAME="NoNoYier"`、`APP_PROJECT_URL` 非空、两个更新默认值为 True，任一缺失即中止构建。
- 新增 `patch_template()`，把 YB 首次启动模板中的两个更新默认值改为 True。
- 修复 `copy_tree()` 无条件排除 `config.json` 导致 `data_default/config.json` 未进入 staging 的构建缺陷；现在只排除运行目录的本机配置，模板始终保留。
- `selftest_exe.py` 新增 `s_edition()`：本地版验证不启用更新通道、目录/便携标记正确、默认开关关闭；YB 版验证更新通道启用、目录/便携标记正确、默认开关开启。
- `s_settings()` 要求设置页存在「桌宠仓库」页并切换到第 4 页。
- 新增 `tests/test_v170_repo_edition.py` 7 项：本地边界、网络拒绝、YB 通道、模板默认值、构建 patch、模板 patch、staging 模板保留。
- 完整单元测试 162 项通过；本地 EXE 与 YB EXE 自检各 44 项通过。

## v1.16.3（2026-12-13）

### 黑屏/卡死根因修复

- `hang.log` 证据：主线程停在 `Thread.start()`，新工作线程在 `_set_tstate_lock()` 阶段执行 `PIL.ImageTk.PhotoImage.__del__`，析构函数跨线程调用 `tk.call("image","delete")`，与 Tcl 解释器互锁。
- `ui_dispatch.py` 新增 `harden_tk_image_finalizers()`：主线程析构照常立即删除；工作线程析构只把删除任务投递回主线程队列，不再直接碰 Tk。
- `SystemPlugin` 由“每 2 秒新建线程”改为 `ThreadPoolExecutor(max_workers=1)`；上一轮未完成就跳过，插件销毁时 `shutdown(wait=False, cancel_futures=True)`。
- `_read_system_async` 不再从工作线程调用 `winfo_exists()`，UI 更新统一经 `self.after` 投递到主线程。

### 键鼠响应角色

- 新增 `Config.input_character()` / `input_character_name()`：男性→布布，女性→一二。
- `PetCanvas.set_input_focus()`：键盘/鼠标一动，用透明底覆盖双只图并绘制对应单只静态形象；窗口位置、大小不变，不重载 GIF。
- `PetWindow._activate_input_focus()` / `_clear_input_focus()`：接入键盘按下、鼠标点击、鼠标滚轮；空闲 1.2 秒恢复常驻形象。
- 画面内显示“布布·键鼠 / 一二·键鼠”小徽标；安静模式下只留画面，不刷气泡。
- `TypingLayer.set_character()` 同步切换键盘配色；`reduce_motion=true` 仍保留按键浮空投影。

### 自定义称呼

- 键鼠气泡、关心语优先使用 `Config.user_address()`：自定义称呼 > 性别默认称呼。
- 本地兜底接话 `_local_with_name()` 也优先带自定义称呼。
- 设置页“你的称呼与身份”补充“键鼠联动角色跟随性别、自定义称呼优先”的说明，中英繁三语同步。

### 验证

- 新增 `tests/test_v163_stability_input.py` 8 项：性别映射、单只形象加载/清除、键帽投影、本地称呼、工作线程图片析构投递、队列取消。
- 全量单元测试 155 项通过。

## v1.16.2（2026-12-13）

### 卡顿与崩溃

- `plugins/__init__.py`：新闻、一言的网络请求全部移到工作线程；主线程不再在插件创建和定时刷新时同步 `urlopen`。新闻主源保留百度热搜，一言保留 hitokoto + 今日诗词双源。
- 新增 `ui_dispatch.py`：工作线程的 `after` 回调统一进入主线程队列，插件卡片与聊天窗口不再从后台线程直接操作 Tk 控件。
- 新增 `stability.py`：1 秒心跳看门狗；主线程超过 12 秒无心跳时把全部线程栈写入 `data/hang.log`，Tk 回调和线程异常写入 `data/crash.log`。日志只留本机数据目录，不上传公开仓库。

### AI 理解与上下文

- 聊天改为单飞 + 队列：一轮只允许一个 AI 请求在飞，连续发送按顺序回复，避免多线程同时读同一份 `chat_history`。
- 发送时冻结 `_turn_history` 快照；`_reply_openai`、`_reply_oiapi`、`_reply_pollinations` 全部读快照，后发的消息不再污染当前回复。
- `_trim_history` 改为按“轮”保留；群聊连续两条 assistant 合并为一条，修复模型把上一条 assistant 当成自己刚说的话继续编的问题。
- 恢复/保存历史统一为最近 60 条，`ai_history_budget` 默认 3000 字；最新一轮无论多长都保留。
- 群聊先校验第一句是否回应用户，再校验第二句是否接得住；复读上一轮或跑题时只重写对应那一句，失败由本地台词接话。
- 新增记忆题判定：`我刚才让你干嘛`、`还记得吗` 一类问题必须复述上一轮用户原话/回答，不能只蹭一个关键词。
- `_build_system` 末尾注入「本轮对话焦点」和意图提示；OIAPI 请求体保留尾部 900 字，并把当前用户原话单独再强调一次。

### 质量

- 新增 `tests/test_v162_chat_context.py` 11 项：按轮裁剪、双 assistant 合并、快照隔离、复读判定、第一句修复、记忆题校验、NoNo 名称碎片误判。
- 全量单元测试 147 项通过，源码自检 43/43 通过。

## v1.16.1（2026-12-13）

### GIF 播放

- 修复「减弱动态」会把形象 GIF 一起冻结的问题：减弱动态只停呼吸位移、待机演出与彩蛋，角色多帧 GIF 仍按自身帧延时播放。
- `_start_breath_loop()` 不再因 `reduce_motion=True` 直接返回；有多帧形象时改走 `_gif_only_tick()`，启动与切换形象后都能立即动起来。
- 顺带清理 `_gif_only_tick()` 里重复的定时器复位语句。
- 设置页文案改为「减弱动态（关掉呼吸、演出与彩蛋；形象 GIF 仍会播放）」，避免误解。

### 质量

- 新增 `tests/test_v161_gif_reduce_motion.py` 3 项：减弱动态仍播放 GIF、正常模式走呼吸节拍、单帧图不空转。
- 实测当前布布皮肤 6 帧推进；切换「布布_原包001」20 帧后继续推进。
## v1.16.0（2026-12-13）

### 启动位置与可见性

- 新增 `window_placement.py`：右上角、左上角、居中、屏幕内夹取、可见比例计算统一成纯函数，首次启动按当前显示器工作区落到右上角。
- 高 DPI、2K/4K、任务栏左/上/右停靠均按 Win32 工作区换算，不再按固定 1920×1080 写死坐标。
- 新增 `_raise_topmost()`：启动 0.9 秒与 6 秒重新抬升一次置顶层级，避免 GamePP 等同样置顶的悬浮层把桌宠压在下面。
- “重置位置”统一改为“移回屏幕中央”，菜单、托盘、原生菜单三处文案同步。

### 稳定与诊断

- 新增 `diagnostics.py`：一键导出系统、屏幕、进程、配置摘要、最近错误日志的脱敏报告；API Key 只显示“已设置/未设置”，路径替换为占位符。
- 关于页新增“导出诊断报告”按钮。
- 新增 `threading.excepthook`，后台线程异常也会落盘；`error.log` 超过 1MB 自动轮转为 `error.log.1`。
- 新增 `update_check.py`：关于页“检查更新”，每天最多静默检查一次 GitHub Releases；同版本不重复打扰。

### 聊天

- 新增 `chat_meta.py`：气泡显示发送时间，当天 `HH:MM`、跨天 `MM-DD HH:MM`、跨年 `YYYY-MM-DD HH:MM`；旧历史没有时间戳就不显示，不伪造。
- 单角色、双角色、群聊三类回复和历史保存都保留时间戳。

### 质量

- 新增 `tests/test_v160_upgrade.py`：位置计算、版本比较、诊断脱敏、聊天时间格式。
- 全量单元测试 133 项通过。
## v1.15.3（2026-12-13）

### 流畅度

- 随机换形象去掉 16 步滑淡演出，选图后立即复用画布切换；洗牌袋一轮不重复规则保留。
- 新增 GIF 数据块结构探测 `_gif_frame_data_info()`，不再对 984 个素材逐帧 seek 解码；动态库扫描首次约 0.25 秒，重复查找由 3 秒短缓存直接命中。
- 启动 1.2 秒后后台预热动态/静态形象索引，第一次开设置页或随机换形象不再现场扫库。
- 设置页改为先映射窗口与加载提示，空闲回调再建控件；去掉 `<Map>/<Configure>` 触发的 172 次全树滚轮重绑和同步 `update_idletasks`。窗口首帧约 0.03 秒，完整内容约 0.7~0.8 秒。
- 聊天历史恢复改为批量构建、末尾只滚动一次，打开聊天窗减少重复排版。
- 滚轮单格步进从 3 个 Tk 单位改为可视高度约 8%，长聊天记录滚动更明显。

### 滚轮

- `bind_wheel_scroll` 遇到已绑定的父容器仍继续递归，后加的消息气泡/标签/天气卡也能收到 `<MouseWheel>`。
- 聊天页在每条新消息、输入提示、天气卡、AI/API 提示创建时单独补绑定；`_on_msg_config` 只刷新 scrollregion，不再每次配置事件重扫整棵消息树。
- 全局滚轮区域表自动剔除已销毁的 Canvas，重复开关设置页不再堆积无效命中项。

### 质量

- 新增 `tests/test_v153_responsiveness.py`：后加控件滚轮、GIF 数据块静止/动态判定。
- 完整单元测试 129 项；源码、本地 EXE、YB EXE 三套 43 项自检保持全通过。

## v1.15.2（2026-12-13）

### 随机换形象与 GIF

- `_random_skin()` 改为洗牌袋：`(模式, 动态/静态)` 各维护一袋，抽完一轮才洗牌；新袋排除当前形象，杜绝连续两次相同。
- GIF 帧循环不再受 `idle_animation` 连坐：关闭呼吸时走 `_gif_only_tick()` 只推进帧；`reduce_motion` 才整体停止。
- `_gif_is_animated()` 增加首/中/末帧画面比对，画面完全一致的伪多帧 GIF 不进入动态池，避免“确认是 GIF 却不动”。

### 今日运势

- 新增 `fortune_result` 持久化（日期、时间、等级、宜忌、颜色），插件卡片重建或重启后原样恢复，不再刷新即丢。
- 去掉新的一天自动占卜，改由用户点击；冷却中只更新底部提示，不覆盖上一次结果。
- 保留 1 小时间隔与每日 24 次上限；底部显示下一次可占卜的绝对时间。

### 星座运势

- 接入 `freehoroscopeapi.com` 日运接口，Vercel 同构接口作备源；英文正文经 OIAPI 压成两句话中文。
- 新增 `horoscope_cache_date` / `horoscope_cache`，按「日期 + 星座」缓存；同一天刷新、重启、切回星座都读同一份结果。
- 接口不可用时用本地稳定文案兜底，星级与颜色由日期+星座哈希决定，不再依赖进程随机化的 `hash()`。

### 质量与许可

- 新增 `tests/test_v152_skin_fortune.py` 6 项：伪动画过滤、洗牌袋整轮不重复、星座缓存跨天、运势冷却/上限、占卜重建恢复、星座重建一致。
- 源码 `main.py --selftest` 43/43 通过；完整单元测试全部通过。
- `LICENSE` 由 Apache-2.0 替换为 GNU GPL v3.0 官方全文；README 与公开仓库同步许可证说明。

## v1.15.1（2026-12-13）

### 启动与动效

- 启动默认位置改为当前显示器工作区右上角，按实际分辨率与任务栏自动适配；旧坐标首次启动迁移一次。
- 随机换形象只从真正多帧的 GIF 池中选择；动态库不再混入静态内置图，同画布换图后帧循环保持运行。

## v1.15.0（2026-12-13）

### 语言与界面

- 语言设置新增「跟随系统」，首次启动按 Windows 界面语言解析；不支持的语言回退简体中文。
- 设置页、聊天窗、右键菜单、托盘菜单、关于页和插件卡片接入统一 `tr()` 静态文案表，新增 240 条三语对照。
- 切换语言后设置页就地刷新，主窗口标题、插件卡片同步重建；英文长句自动换行，按钮文字保持居中。
- 语言选项在英文界面显示 `Follow system / Simplified Chinese / Traditional Chinese / English`，其中 `auto` 保留为原始设置值。

### 双版本并行

- 单实例互斥名追加 `APP_EDITION`：本地版 `BuBuYiErPet_local_SingleInstance`，YB 版 `BuBuYiErPet_YB_SingleInstance`，两版可同时运行。
- 数据目录继续隔离：本地版项目内 `data/`，YB 版 `%APPDATA%\NoNoYier`。
- YB 分享版优先注册 `Ctrl+Alt+Shift+P/C/S`，本地版使用 `Ctrl+Alt+P/C/S`；冲突时各自回退备用键位。

### 发布与仓库

- 公开 Release 只保留最新版本与上一代，旧 Release 及附件由工作流自动删除；git tag 保留用于追溯。
- 公开仓库不再上传 `.sha256`，也不再保留更新日志文件与更新日志段落；升级说明只留在本地。
- 公开 README 更新 v1.15.0、双版本快捷键与语言说明。

## v1.14.4（2026-12-13）

### 界面文案

- 设置页演出说明改为「逐帧演出（内置动画帧）」。
- 源码注释、README、docs 与历史记录统一使用自有素材与内置动画表述。
- 仓库不再提供或上传 SHA-256 校验文件，Release 只上传 `YIERBUBU.exe`。

## v1.14.3（2026-12-12）

### 点歌完整音频恢复

- 修复 `plugins/__init__.py::_audio_candidates()` 缓存命中后 `return` 的缺陷：缓存时长校验失败被删除后，生成器原本已耗尽，直接落到「版权限制：找不到完整音频」。现在缓存候选之后继续产出网络源，不会因旧缓存损坏而整首放弃。
- `music_providers.iter_full_sources()` 增加 GD 音乐 320k 与 Meting 兜底；网易、QQ、酷我、未知来源都保留官方源、跨源同曲与 B 站完整音频。
- 实测「海屿你 / 马也_Crabbit」网易 id 1973665667：11,839,725 B，解析 295.968 秒，完整判定通过。

### 后台运行再次收口

- 点歌 B 站抽取的 yt-dlp 子进程使用自带 `Popen` 隐藏窗口；我们自己的 ffmpeg 继续走 `run_hidden()`。
- `autostart.py`、`main.py`、`pet_window.py`、`pool_icons.py`、`settings_dialog.py`、`plugins/__init__.py`、`temp_probe.py` 的 taskkill / PowerShell / LhmBridge / 外部命令全部统一到 `CREATE_NO_WINDOW` + `SW_HIDE`。
- 任何播放、歌词解析、截图、硬件监控、退出清理都不再弹黑色控制台。

### 界面文字完整可见

- 设置页默认宽度 480 → 680，最小 620；长说明、复选框文案自动换行；所有文本左对齐，按钮文字居中。
- 去掉 Tk 不渲染的 emoji 字符，解决“空格/空白无文字”的空框；外观页顶部新增「你的称呼与身份」，性别、默认称呼说明、自定义称呼和实时预览直接可见。
- AI 训练中心 560 → 760，6 个标签改为纯文字，不再截成「一二设 / 布布设 / 双只设…」。
- 关于页 480 → 760，支持纵向滚动，长文换行；标题与正文左对齐，关闭按钮居中。
- 关于页信息区新增右对齐「IP角色原创作者：黄小B」，下一行加入二创项目说明并感谢原创作者。
- 关于页头部继续使用一二/布布真实缩略图，不使用字符图标。

### AI 角色扮演与称呼

- system prompt 增加显式角色卡：一二知道自己是白色小熊猫，布布知道自己是棕色小熊，两只都不扮演用户、不写旁白。
- 自称统一用「我」；输出兜底按当前说话人清洗，避免误改另一只角色的名字。
- 早先竞速通道“谁先返回就直接返回”绕过了身份清洗，本版所有返回路径都经过 `_fix_identity()`。
- 称呼优先级：自定义名 > 男性 NoNo哥 / 女性 一二姐；进入 AI 聊天、气泡关心语、待机台词与记忆反馈。

### YB 公开分享版

- EXE 文件名改为 `YIERBUBU.exe`；对外项目名「NoNo哥♥一二姐桌面宠物」，简称 YB。
- 本地源码项目仍叫「布布一二桌宠」，完整保留源码、tests、docs、tools 与本地数据，不对外暴露。
- 公开仓库 README 重写，只介绍成品使用，不提本地源码目录、创作者本机路径、聊天记录或私人素材。


## v1.14.2（2026-12-12）

### 项目形态纠正：本地源码版与 YB 分开

- 本地项目名恢复为「布布一二桌宠」，`APP_DISPLAY_NAME` 不再写 `NoNo哥♥一二姐`；新增 `APP_EDITION="local"`、`APP_PORTABLE=True`、`APP_DATA_DIR_NAME="BubuYier"`。
- v1.14.1 把本地项目直接改成独立应用是误改；本轮把独立版改为**单独构建产物**，源码项目继续保留完整源码、测试、文档与项目文件。
- `_get_app_dir()` 按形态分流：本地源码/EXE 用项目内 `data/`；YB 构建时 `APP_PORTABLE=False`，永远写 `%APPDATA%\NoNoYier`，不读取运行目录数据。

### 用户身份与称呼

- 新增配置键 `user_gender`（默认 `female`）与 `user_custom_name`（默认空）。
- `Config.user_address()`：自定义名优先；否则女性称「一二姐」、男性称「NoNo哥」。
- 设置页 AI 页新增「你的称呼与身份」区块：性别单选、自定义称呼、说明文案与实时预览。
- AI system prompt 注入身份锁定：布布/一二自称只用「我」，称呼用户用设定地址；群聊示例里残留的第三人称与“你”已清理。
- 新增输出兜底 `_fix_identity()`：模型偶发「一二觉得 / 布布会在 / 用户」时清洗为「我觉得 / 我会在 / NoNo哥或一二姐」。
- 聊天气泡开场、待机台词、上下班情境、关心提醒接入 `{name}` 占位并替换为用户称呼。

### 后台运行：彻底不弹黑窗

- 新增 `proc_util.py`：`hidden_kwargs()` / `run_hidden()` / `popen_hidden()` 统一带 `CREATE_NO_WINDOW` 与 `STARTFUSESHOWWINDOW + SW_HIDE`。
- 点歌 B 站兜底的 `music_providers.py` ffmpeg 调用改为 `run_hidden()`，修复开始播放时弹出的黑色解析窗口。
- 插件截图 PowerShell、硬件监控、托盘/退出 taskkill、LhmBridge 等子进程全部复核并补隐藏参数。
- `启动桌宠.bat` 改为 `pythonw + start /B`，不再保留控制台；`一键运行.bat` 解除锁定/加防火墙/启动全部静默执行。

### 天气更准更完整

- 腾讯 `observe` 原本没有体感字段；新增体感估算（温度 + 湿度 + 蒲福风级换算风速），补齐 `feels`、`wind(km/h)`。
- 风力播报不再出现「风力东风4-5级」的重复前缀，直接显示「东风4-5级」。

### 隐私复核与发布

- YB 改用中性构建根目录 + 干净虚拟环境重建，清除依赖 `dist-info/RECORD` 中残留的本机用户目录路径。
- 解包复核：内嵌文件不再命中本机用户名、用户盘路径或密钥样式字符串；产物 121,554,263 B。
- YB 关于页的项目地址由构建脚本写入 `https://github.com/huazhao698/YIERBUBU`，本地源码版仍保持为空。
- GitHub Release 附件已替换为这一版（`NoNo.exe`，121,554,263 B），仓库内 LFS 指针同步更新。
- GitHub 私有仓库 `huazhao698/YIERBUBU` 已建立，README、CHANGELOG、横幅、图标与 YB EXE 已上传；Release `v1.14.2` 由 Actions 生成附件。
- GitHub Release 会剥离附件名中的非 ASCII 字符，附件显示为 `NoNo.exe`；下载后建议手动改回 `NoNo哥♥一二姐.exe`，程序内部显示名与版本资源不受影响。

### 验证

- 完整回归 110 项通过；源码 `main.py --selftest` 43/43、退出码 0。
- YB `--selftest` 退出码 0；FileVersion/ProductVersion 均为 1.14.2，ProductName 为 `NoNo哥♥一二姐`。
- 设置窗真实 Tk 实例化通过，称呼预览为「桌宠会称呼你为「一二姐」…」。
- 身份清洗实测：`[一二]一二觉得用户今天很累` → `[一二]我觉得NoNo哥今天很累`。
- 天气实测合肥：6°C、体感 -1°C、湿度 99%、北风4-5级、今日 3~8°C。

## v1.14.1（2026-12-12）

> 本版曾把独立分享名直接套到本地项目；v1.14.2 已纠正为本地源码版 + 单独 YB 构建，以下独立应用记录仅作为构建能力保留。


### 默认状态：音效与插件全关，退出记住最后一次

- 内置默认 `enable_sfx=False`；`plugins.PLUGIN_CATALOG` 16 个插件默认全部关闭。
- 首次启动模板 `data_default/config.json` 同步全关；老配置做一次性归零，之后完全跟随用户操作。
- 新增 `Config.flush()`，`_quit()` 退出前主动落盘；托盘退出、菜单退出、系统关机路径都复用同一份配置。

### 独立应用：NoNo哥♥一二姐

- 新增 `packaging/windows_nono.spec`，PyInstaller 单文件构建，显示名 `NoNo哥♥一二姐`，版本资源 `tools/version_info_nono.txt`（FileVersion/ProductVersion 1.14.1）。
- 用户上传熊图做圆角方图标：新增 `tools/make_app_icon.py`，生成 `assets/icons/nono_1024.png`、`nono.ico`（16–256 多尺寸）、`nono.icns`（16–1024）。
- Windows 数据目录混合策略：项目内有 `data/` 继续便携；单独下载的 EXE 首次写到 `%APPDATA%\NoNoYier`，不在桌面生成一堆文件。
- 新增 `packaging/build_windows_nono.ps1` 一键构建；`tools/build_release.ps1` 增加 `-ExeName`，发布包支持新应用名。

### macOS 构建套件（不伪造 .app）

- 新增 `packaging/macos_nono.spec`（`BUNDLE` + `.icns` + `LSMinimumSystemVersion 10.15`）、`packaging/build_macos.command`、`packaging/requirements-build.txt`、`.github/workflows/build-macos.yml`。
- macOS 冻结后数据目录改为 `~/Library/Application Support/NoNoYier`，避免写进签名 App 包。
- macOS 透明窗口改用 Tk 原生 `-transparent` + `systemTransparent`；`-transparentcolor` 仍只在 Windows 使用。
- 限制说明：PyInstaller 不能从 Windows 交叉编译 `.app`，本轮真实可交付的是 Windows 单文件 EXE；macOS 需在 Mac 上执行一键脚本或用 CI 产出。

### 界面：文字不再被窗口裁掉

- 关于页从 440×700 固定不可缩放改为 480×自适应高度、`resizable(True, True)`、Canvas + 滚动条；正文宽度跟随窗口。
- 关于页头部去掉 `🐼🐻` emoji，换成一二/布布真实透明缩略图；表情数、插件数、快捷键仍全部动态读取。
- 设置页按屏幕高收敛（`min(680, 屏幕高-90)`），最小尺寸同步下调，保留整页滚动。
- AI 训练中心改为可缩放、最小 520×470，参数页 Canvas 宽度跟随窗口，不再固定 500。

### 验证

- 新增 `tests/test_v141_defaults_ui.py` 7 项：默认全关、首启模板、flush、图标透明度、双平台 spec、关于页素材。
- 完整回归 110 项通过；源码自检 43/43；Windows 独立 EXE `--selftest` 43/43、exit 0。
- Windows 独立 EXE 114,858,493 B、FileVersion/ProductVersion 1.14.1、ProductName `NoNo哥♥一二姐`，SHA256 `5494FF00CE3F324CB4D2DC215B5C7CBABBA3B9B2E74F7751A31EAC0F17EA78C0`。


## v1.14.0（2026-12-12）

### 天气：腾讯结构化主源 + 区县 + 预警

- 新增 `weather_service._fetch_tencent()`：先 `wis.qq.com/city/matching` 补全省市，再取 `observe / forecast_24h / alarm`；`province` 强制非空，区县仅腾讯支持。
- 展示补齐：当前温度、天气、体感、湿度、风向风力、今日高低温、气象预警、数据源、更新时间；风力不再被当成 km/h 写。
- 缓存改为 10 分钟，键含区县；设置页新增“区县（选填）”，保存时对比旧值并 `clear_cache()`；自动定位换城市会清空区县。
- wttr / Open-Meteo 缺温度/湿度时返回 `None`，不再写 0°C；三源全挂返回 `None`，卡片明确显示“实时天气暂不可用”。
- 聊天提示词加入“预警必须原样转述、不得编造等级”。

### 点歌：取消试听，只放完整曲，歌词同步

- 新增 `music_providers.py`：多源搜索、原唱锚点排序、完整源惰性产出、MP3/M4A/FLAC/WAV/OGG 时长解析、LRC 解析、按歌名+歌手匹配歌词、B 站整首兜底。
- 完整度规则：真实时长 ≥ 原曲 92%，容差 2 秒，最低 60 秒；缓存和下载文件都校验，短片段直接删除。
- 下载层校验音频魔数（ID3/MP3 帧/M4A/FLAC/OggS/WAV），HTML 错误页、11 秒提示音、60 秒试听、45 秒 Meting 片段一律拒收。
- 移除酷我 `antiserver` 与 Meting 片段候选；官方源拿不到时改走 B 站 `yt-dlp + ffmpeg`，实测《稻香》223.5s/5.36MB、《孤勇者》256.0s/6.15MB。
- 歌词按歌名+歌手跨源匹配，支持一行多时间轴、`[offset:]`、毫秒/百分秒；确实无歌词时显示“暂无同步歌词”。
- 修复 `plugins._load_lyrics` 的重复 `except`（原文件会直接 `SyntaxError`，导致整个插件模块无法导入）。
- 修复“仅歌词模式”后按播放键重放上一首：停止 MCI 并清空 `temp_file`。
- 点歌设置新增网易云 / QQ 音乐 Cookie（选填），用于付费曲官方完整音频。

### 构建与测试

- 版本号、EXE 版本资源、默认配置模板同步到 `1.14.0`；spec 加入 `music_providers` 与 `collect_submodules('yt_dlp')`。
- 新增 `tests/test_v140_music_weather.py`；完整回归 103 项全部通过；EXE `--selftest` 43/43、exit 0。
- 正式 EXE 112,438,735 B、SHA256 `2606910A12E632621DD0268C2324D598AF36CC2FA9F7E5BF728927A31F46F900`；发布包 829 条目、`HIGH=0 MEDIUM=0 LOW=0`，包内 EXE 与项目根一致，解压后 `--selftest` 43/43。
- 文档同步：README、CHANGELOG、启动问题说明、接口源清单、架构说明、最终检查；旧 v1.13.1 源码备份与旧发布包删除，只留 `src_v1.14.0`。

> 更早的版本记录已清理。







