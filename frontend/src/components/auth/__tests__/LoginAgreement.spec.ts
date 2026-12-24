import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import LoginAgreementDialog from '../LoginAgreementDialog.vue'
import LoginAgreementPrompt from '../LoginAgreementPrompt.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

const documents = ['Terms', 'Privacy', ' ', 'Regions'].map((title, index) => ({ id: `doc-${index}`, title, content_md: '' }))
const RouterLink = { props: ['to'], template: '<a target="_blank" :data-document="to.params.documentId"><slot /></a>' }
const global = { stubs: { RouterLink } }

describe('login terms', () => {
  it('lists every named document in full rows and answers accept or reject', async () => {
    const wrapper = mount(LoginAgreementDialog, { props: { documents, updatedAt: '2026-12-20' }, global })
    expect(wrapper.findAll('a').map((link) => link.attributes('data-document'))).toEqual(['doc-0', 'doc-1', 'doc-3'])
    expect(wrapper.get('.ag-auth-documents').attributes('style')).toContain('--ag-rooms: 3')
    await wrapper.get('.btn-secondary').trigger('click')
    await wrapper.get('.btn-primary').trigger('click')
    expect(wrapper.emitted('reject')).toHaveLength(1)
    expect(wrapper.emitted('accept')).toHaveLength(1)
  })

  it('says that the terms come first and opens them until they are accepted', async () => {
    const wrapper = mount(LoginAgreementPrompt, { props: { accepted: false, documents, mode: 'modal' }, global })
    expect(wrapper.text()).toContain('legal.loginAgreementPrompt.noticeTitle')
    await wrapper.get('button').trigger('click')
    expect(wrapper.emitted('open')).toHaveLength(1)
    await wrapper.setProps({ accepted: true })
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('takes consent by a box that names its documents', async () => {
    const wrapper = mount(LoginAgreementPrompt, { props: { accepted: false, documents, mode: 'checkbox' }, global })
    const box = wrapper.get('#login-agreement-consent')
    expect(wrapper.get('label').attributes('for')).toBe('login-agreement-consent')
    expect(wrapper.findAll('a')).toHaveLength(3)
    await box.setValue(true)
    await box.setValue(false)
    expect(wrapper.emitted('accept')).toHaveLength(1)
    expect(wrapper.emitted('reject')).toHaveLength(1)
  })
})
