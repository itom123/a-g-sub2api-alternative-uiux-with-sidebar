import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import GlobalReasoningEffortSettings from '../GlobalReasoningEffortSettings.vue';
import ReasoningEffortPolicyFields from '@/components/admin/group/ReasoningEffortPolicyFields.vue';

const api = vi.hoisted(() => ({ getGlobalReasoningEffortSettings: vi.fn(), updateGlobalReasoningEffortSettings: vi.fn() }));
vi.mock('@/api/admin/reasoningEffort', () => api);
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));

const rules = [
  { from: 'none', to: 'low', model: 'gpt-6', match_type: 'prefix' },
  { from: 'none', to: 'high', model: 'gpt-6.2-sol', match_type: 'exact' },
  { from: 'high', to: 'medium', model: 'gpt-6', match_type: 'prefix' },
];
const mountSettings = () => mount(GlobalReasoningEffortSettings, { global: { stubs: { Icon: true, Select: { props: ['id', 'modelValue'], template: '<div :id="id">{{ modelValue }}</div>' } } } });

beforeEach(() => {
  vi.clearAllMocks();
  api.getGlobalReasoningEffortSettings.mockResolvedValue({ enabled: true, mappings: rules });
  api.updateGlobalReasoningEffortSettings.mockImplementation(async (settings) => settings);
});

describe('global reasoning effort settings', () => {
  it('keeps the screenshot fields, preserves nonadjacent scope order, and saves reordering', async () => {
    const wrapper = mountSettings();
    await flushPromises();
    const editor = wrapper.getComponent(ReasoningEffortPolicyFields);
    expect(editor.props('mappingsOnly')).toBe(true);
    expect(wrapper.find('#global-reasoning-max-effort').exists()).toBe(false);
    expect(editor.props('mappings')).toHaveLength(3);
    expect(wrapper.findAll('input[type="text"]')).toHaveLength(3);
    await wrapper.findAll('button[aria-label="admin.settings.globalReasoning.moveUp"]')[1].trigger('click');
    await wrapper.findAll('button').find((button) => button.text() === 'common.save')!.trigger('click');
    await flushPromises();
    expect(api.updateGlobalReasoningEffortSettings).toHaveBeenCalledWith({ enabled: true, mappings: [rules[1], rules[0], rules[2]] });
    expect(wrapper.get('[role="status"]').text()).toBe('admin.settings.globalReasoning.saved');
  });

  it('blocks saves until loading succeeds and exposes retry', async () => {
    api.getGlobalReasoningEffortSettings.mockRejectedValueOnce(new Error('offline'));
    const wrapper = mountSettings();
    await flushPromises();
    expect(wrapper.get('fieldset').attributes('disabled')).toBeDefined();
    expect(wrapper.get('[role="alert"]').text()).toBe('admin.settings.globalReasoning.loadError');
    expect(api.updateGlobalReasoningEffortSettings).not.toHaveBeenCalled();
    await wrapper.findAll('button').find((button) => button.text() === 'admin.settings.globalReasoning.retry')!.trigger('click');
    await flushPromises();
    expect(wrapper.get('fieldset').attributes('disabled')).toBeUndefined();
  });

  it('blocks invalid rows and retains edits after a failed save', async () => {
    const wrapper = mountSettings();
    await flushPromises();
    const editor = wrapper.getComponent(ReasoningEffortPolicyFields);
    const rows = editor.props('mappings');
    editor.vm.$emit('update:mappings', [{ ...rows[0], pairs: [{ ...rows[0].pairs[0], to: '' }] }]);
    await flushPromises();
    await wrapper.findAll('button').find((button) => button.text() === 'common.save')!.trigger('click');
    expect(api.updateGlobalReasoningEffortSettings).not.toHaveBeenCalled();
    editor.vm.$emit('update:mappings', rows);
    await flushPromises();
    api.updateGlobalReasoningEffortSettings.mockRejectedValueOnce(new Error('offline'));
    await wrapper.findAll('button').find((button) => button.text() === 'common.save')!.trigger('click');
    await flushPromises();
    expect(editor.props('mappings')).toHaveLength(3);
    expect(wrapper.get('[role="alert"]').text()).toBe('admin.settings.globalReasoning.saveError');
  });

  it('does not turn an invalid response into a saveable empty policy', async () => {
    api.getGlobalReasoningEffortSettings.mockResolvedValueOnce({});
    const wrapper = mountSettings();
    await flushPromises();
    expect(wrapper.get('fieldset').attributes('disabled')).toBeDefined();
    expect(wrapper.get('[role="alert"]').text()).toBe('admin.settings.globalReasoning.loadError');
    expect(api.updateGlobalReasoningEffortSettings).not.toHaveBeenCalled();
  });
});
