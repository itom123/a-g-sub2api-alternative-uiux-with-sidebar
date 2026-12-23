import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { describe, expect, it } from 'vitest'
import en from '@/i18n/locales/en/admin/accounts'
import zh from '@/i18n/locales/zh/admin/accounts'
import CloudRegionField from '../CloudRegionField.vue'
import Select from '@/components/common/Select.vue'

function field(locale: string, service: 'bedrock' | 'vertex', modelValue: string, editable = false) {
  return mount(CloudRegionField, {
    props: { id: 'region', service, modelValue, editable },
    global: {
      plugins: [createI18n({ legacy: false, locale, messages: { en: { admin: en }, zh: { admin: zh } } })],
    }
  })
}

describe.each(['en', 'zh'])('cloud regions in %s', (locale) => {
  it('suggests the same 23 Bedrock codes in both forms and keeps custom edits', async () => {
    const create = field(locale, 'bedrock', 'ap-northeast-1')
    const edit = field(locale, 'bedrock', 'custom-code', true)
    const options = create.getComponent(Select).props('options')
    const codes = options.filter(item => !item.disabled).map(item => item.value)
    expect(options.filter(item => item.disabled)).toHaveLength(5)
    expect(new Set(codes).size).toBe(23)
    expect(edit.findAll('option').map(el => el.attributes('value'))).toEqual(codes)
    const tokyo = locale === 'zh' ? '东京' : 'Tokyo'
    expect(create.get('#region').text()).toContain(tokyo)
    expect(edit.get('[value="ap-northeast-1"]').attributes('label')).toBe(tokyo)
    expect(edit.get('input').element.value).toBe('custom-code')
    await edit.get('input').setValue('another-code')
    expect(edit.emitted('update:modelValue')).toEqual([['another-code']])
    expect(JSON.stringify(options)).not.toContain('admin.accounts.')
    create.unmount()
    edit.unmount()
  })

  it('shows all 24 Vertex codes and sends the code without the location name', async () => {
    const view = field(locale, 'vertex', 'australia-southeast1')
    const select = view.getComponent(Select)
    const options = select.props('options')
    const codes = options.filter(item => !item.disabled).map(item => item.value)
    expect(options.filter(item => item.disabled)).toHaveLength(4)
    expect(new Set(codes).size).toBe(24)
    expect(codes).toEqual(expect.arrayContaining(['global', 'us', 'eu', 'us-central1', 'us-east4']))
    expect(JSON.stringify(options)).not.toContain('admin.accounts.')
    expect(view.get('#region').text()).toContain(locale === 'zh' ? '悉尼' : 'Sydney')
    select.vm.$emit('update:modelValue', 'us-east4')
    expect(view.emitted('update:modelValue')).toEqual([['us-east4']])
    await view.setProps({ modelValue: 'existing-location' })
    expect(view.get('#region').text()).toContain('existing-location')
    view.unmount()
  })
})
