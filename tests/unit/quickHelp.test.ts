import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SurfaceAtlas } from '../../src/components/SurfaceAtlas';
import { RoutineOverviewModal } from '../../src/components/RoutineOverviewModal';
import { quickHelpContext } from '../../src/components/Learning';
import { defaults as coachDefaults } from '../../src/lib/coach';
import { createEmptyLearnerMemory } from '../../src/lib/storage';

describe('3.10.1 随手问 AI 补齐', () => {
  it('二次曲面识别每个曲面卡片都有随手问 AI 按钮', () => {
    const html = renderToStaticMarkup(React.createElement(SurfaceAtlas));
    expect(html).toContain('二次曲面识别');
    expect(html).toContain('随手问 AI');
    expect(html).not.toContain('katex-error');
  });

  it('题型做题套路的每一条母题都有随手问 AI 按钮', () => {
    const html = renderToStaticMarkup(
      React.createElement(RoutineOverviewModal, {
        isOpen: true,
        subject: 'math',
        focusRoutineId: 'math_limit_one_inf',
        onClose: () => {},
      }),
    );
    expect(html).toContain('题型做题套路');
    expect((html.match(/随手问 AI/g) || []).length).toBeGreaterThan(5);
    expect(html).not.toContain('katex-error');
  });

  it('随手问 AI 会把当前材料、个人学情、教学偏好和上次讲解一起交给统一老师提示词', () => {
    const memory = createEmptyLearnerMemory();
    memory.habits = ['看到根式先想有理化'];
    memory.teachingStyle = '先给最终式方向，再一层层拆包装';
    const context = quickHelpContext(
      '二次曲面识别 · 柱面\n标准方程：$x^2+y^2=1$',
      'math',
      { ...coachDefaults, notes: '先讲人话，别堆术语' },
      memory,
      '上次讲到缺变量看柱面',
    );
    expect(context).toContain('【当前学习材料】');
    expect(context).toContain('标准方程：$x^2+y^2=1$');
    expect(context).toContain('【学生学情】');
    expect(context).toContain('看到根式先想有理化');
    expect(context).toContain('先给最终式方向');
    expect(context).toContain('【教学偏好】先讲人话，别堆术语');
    expect(context).toContain('【上次讲解】');
  });
});