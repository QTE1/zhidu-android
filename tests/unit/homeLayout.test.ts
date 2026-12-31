import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {GlassIcon} from '../../src/components/GlassIcon';

const ROOT = path.resolve(__dirname, '../..');
const dashboard = fs.readFileSync(path.join(ROOT, 'src/components/Dashboard.tsx'), 'utf-8');
const studyCss = fs.readFileSync(path.join(ROOT, 'src/study.css'), 'utf-8');

describe('3.17.1 首页排版与入口图标（源码级回归）', () => {
  it('3D模型和二次曲面识别使用不同的立体图标', () => {
    expect(dashboard).toContain('<GlassIcon name={id}/>');
    expect(dashboard).toContain('<GlassIcon name="cone"/>');
    const glyph = (name:'geo3d'|'cone') => renderToStaticMarkup(createElement(GlassIcon,{name})).match(/<path[^>]+d="([^"]+)"/)?.[1]
    expect(glyph('geo3d')).toBeTruthy();
    expect(glyph('cone')).toBeTruthy();
    expect(glyph('geo3d')).not.toBe(glyph('cone'));
  });

  it('所有功能入口并入同一 study-routes 网格，移除独立窄行容器', () => {
    expect(dashboard).not.toContain('className="home-special-row"');
    expect(dashboard).not.toContain('className="skill-pair"');
    // 既有 testid 保留（mode-* 为动态拼接）
    expect(dashboard).toContain("data-testid={'mode-'+id}");
    expect(dashboard).toContain("{id:'geo3d'");
    for (const id of ['home-calc-entry', 'home-exam-entry', 'daily-share-entry', 'home-surfaces-entry', 'home-ode-entry']) {
      expect(dashboard).toContain(`data-testid="${id}"`);
    }
  });

  it('统一网格 CSS：两列、奇数末项跨整行、无居中窄行', () => {
    expect(studyCss).toContain('grid-template-columns:repeat(2,minmax(0,1fr))');
    expect(studyCss).toContain(':last-child:nth-child(odd){grid-column:1/-1}');
  });
});
