import { createTranslator } from '../../packages/i18n/index.ts';
import catalog from './i18n/zh-CN.json';
const text = createTranslator('system', catalog.messages);
const helpUrl = 'https://www.lotusshared.cn/yunzai/';
const helpAlias = /^(?:#(?:原神|星铁|绝区零)?|\/)?(?:命令|帮助|菜单|help|说明|功能|指令|使用说明)$/u;

export function isSystemHelpAlias(message: string): boolean {
  const input = message.trim();
  return helpAlias.test(input) || /^(?:[&＆]|#(?:星布谷地|杏鲍菇)|planet|pp|p)\s*(?:社区)?(?:帮助|help|命令|菜单|说明|功能|指令|使用说明)$/iu.test(input);
}

export function systemHelpReply(): string {
  return text('index.text_47ea7e256d', { helpUrl });
}
