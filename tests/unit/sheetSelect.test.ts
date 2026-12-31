import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SheetSelect, selectChoices } from '../../src/components/Sheets';

describe('SheetSelect 空字符串子节点回归（3.9.1）', () => {
  it('selectChoices 过滤掉空字符串/false/null/数字等非 React 元素', () => {
    const option = React.createElement('option', { value: 'm1' }, '模型一');
    const choices = selectChoices(['', false, null, undefined, 0, option]);
    expect(choices).toHaveLength(1);
    expect(choices[0].props.value).toBe('m1');
  });

  it('模型未选择（空字符串）时 SheetSelect 能正常渲染且不读取 undefined.props', () => {
    const model = '';
    const rows = [{ id: 'm1' }];
    const html = renderToStaticMarkup(
      React.createElement(
        SheetSelect,
        { 'aria-label': '对话模型' as never, value: model, onChange: () => {} },
        React.createElement('option', { value: '' }, '请选择模型'),
        !!model && !rows.some((m) => m.id === model) && React.createElement('option', { value: model }, model),
        rows.map((m) => React.createElement('option', { key: m.id, value: m.id }, m.id)),
      ),
    );
    expect(html).toContain('aria-label="对话模型"');
    expect(html).toContain('请选择模型');
  });

  it('读图模型为空字符串时也不会把空串传给选项列表', () => {
    const visionModel = '';
    const alternatives = [{ id: 'v1' }, { id: 'v2' }];
    const choices = selectChoices([
      React.createElement('option', { key: 'empty', value: '', disabled: true }, '请选择读图模型'),
      !!visionModel && !alternatives.some((x) => x.id === visionModel) &&
        React.createElement('option', { key: 'missing', value: visionModel }, visionModel),
      alternatives.map((m) => React.createElement('option', { key: m.id, value: m.id }, m.id)),
    ]);
    expect(choices.map((c) => c.props.value)).toEqual(['', 'v1', 'v2']);
  });
});