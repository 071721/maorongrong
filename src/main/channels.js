/* 毛茸茸 v0.3 — IPC 通道集中定义（只允许这里出现通道字符串） */
'use strict';
module.exports = {
  // 平台 -> 渲染层（标准事件流）
  EVENT: 'platform:event',
  // 平台 -> 渲染层（设置/状态）
  SETTINGS_DATA: 'settings-data',
  SETTINGS_STATE: 'settings-state',
  VISIBILITY: 'visibility',
  SHORTCUT: 'shortcut',
  KEY_ERROR: 'key-error',
  // 平台 -> 渲染层（宠物）
  PET_LOAD: 'pet:load',
  // 平台 -> 两个窗口（当前宠物变化通知：{ activeId, pets, error? }）
  PET_ACTIVE: 'pet:active',
  // 设置窗口 -> 平台（请求切换宠物：id）
  PET_SWITCH: 'pet:switch',
  // 平台 -> 渲染层（装载结果回报：{ ok, id, error?, rolledBack? }，P1-1 回滚用）
  PET_LOAD_RESULT: 'pet:load-result',
  // 渲染层 -> 平台
  SET_INTERACTIVE: 'set-interactive',
  SET_SETTING: 'set-setting',
  SAVE_SETTINGS: 'save-settings',
  APPLY_SETTINGS: 'apply-settings',
  OPEN_SETTINGS: 'open-settings',
  CLOSE_SETTINGS: 'close-settings',
  REGISTER_SHORTCUT: 'register-shortcut',
  DRAG_BEGIN: 'drag-begin',
  DRAG_END: 'drag-end',
  DRAG_SETTINGS: 'drag-settings',
  // 设置窗口：最小化 / 最大化还原（自绘标题栏窗口没有系统按钮）
  MIN_SETTINGS: 'min-settings',
  TOGGLE_MAX_SETTINGS: 'toggle-max-settings',
  SETTINGS_WIN_STATE: 'settings-win-state',
  CHECK_UPDATE: 'check-update',
  OPEN_FEEDBACK: 'open-feedback',
  // 第三批第 14 条：用邮件客户端反馈（mailto 预填版本/系统/指纹）
  OPEN_MAIL: 'open-mail',
  APP_QUIT: 'app-quit',
  // invoke/handle
  PET_LIST: 'pet:list',
  // 第三批：安装 / 卸载第三方 .mrpet 宠物包（invoke，返回 {ok, id|reason}）
  PET_INSTALL: 'pet:install',
  PET_UNINSTALL: 'pet:uninstall',
  EXPORT_CONFIG: 'export-config',
  IMPORT_CONFIG: 'import-config',
  GET_TYPING_COUNT: 'get-typing-count',
  // 第 4 条：关于页版本号 + 包 sha256 前 8 位（源码运行显示开发版）
  GET_BUILD_INFO: 'get-build-info',
  // 关于页看过的版本：用于「未读更新内容」提示
  MARK_UPDATE_SEEN: 'mark-update-seen',
  // 关于页打开时主动取一次公告（不定时联网）
  GET_UPDATE_NOTES: 'get-update-notes',
  // 第 5/6 条：设置撤销与恢复默认
  UNDO_SETTINGS: 'undo-settings',
  RESET_SETTINGS: 'reset-settings',
  // 第 7 条：行为参数「演示一下」
  DEMO_BEHAVIOR: 'demo-behavior'
};
