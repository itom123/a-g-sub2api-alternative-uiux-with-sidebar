import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { createPinia } from "pinia";
import { createI18n } from "vue-i18n";
import type { SubscriptionPlan } from "@/types/payment";
import SubscriptionPlanCard from "../SubscriptionPlanCard.vue";

const i18n = createI18n({
  legacy: false,
  locale: "en",
  fallbackWarn: false,
  missingWarn: false,
  messages: {
    en: {
      payment: {
        days: "days",
        weeks: "weeks",
        months: "months",
        perMonth: "month",
        models: "Models",
        planCard: {
          quota: "Quota",
          rate: "Rate",
          unlimited: "Unlimited",
        },
        subscribeNow: "Subscribe now",
      },
    },
  },
});

const mountPlanCard = (groupPlatform: string, overrides: Partial<SubscriptionPlan> = {}) =>
  mount(SubscriptionPlanCard, {
    props: {
      plan: {
        id: 1,
        group_id: 10,
        group_platform: groupPlatform,
        name: "Pro",
        price: 10,
        amount: 1000,
        features: [],
        rate_multiplier: 1,
        validity_days: 30,
        validity_unit: "day",
        supported_model_scopes: ["claude", "gemini_text", "gemini_image"],
        is_active: true,
        ...overrides,
      },
    },
    global: { plugins: [i18n, createPinia()] },
  });

describe("SubscriptionPlanCard", () => {
  it('disables purchase for an active subscription on the same platform, not just the same group', async () => {
    const wrapper = mountPlanCard('openai')
    await wrapper.setProps({ activeSubscriptions: [{ id: 9, group_id: 99, group: { platform: 'openai' }, status: 'active', expires_at: '2099-01-01T00:00:00Z' }] })
    expect(wrapper.get('button').attributes('disabled')).toBeDefined()
    await wrapper.get('button').trigger('click')
    expect(wrapper.emitted('select')).toBeUndefined()
    await wrapper.setProps({ activeSubscriptions: [] })
    expect(wrapper.get('button').attributes('disabled')).toBeUndefined()
    wrapper.unmount()
  })

  it("does not show Antigravity model scopes for OpenAI plans", () => {
    const text = mountPlanCard("openai").text();

    expect(text).not.toContain("Claude");
    expect(text).not.toContain("Gemini");
    expect(text).not.toContain("Imagen");
  });

  it("shows model scopes for Antigravity plans", () => {
    const text = mountPlanCard("antigravity").text();

    expect(text).toContain("Claude");
    expect(text).toContain("Gemini");
    expect(text).toContain("Imagen");
  });

  // #4607：管理端保存的单位是复数（months/weeks），此前用户侧只匹配单数
  // 'month'，「1 个月」的套餐卡片被显示成「1天」。测试环境的 vue-i18n 为
  // runtime 构建（v11 起 JIT 编译消息），按测试内 messages 的译文断言单位分支。
  it("renders plural admin-form validity units instead of mislabeled days (#4607)", () => {
    expect(mountPlanCard("openai", { validity_days: 1, validity_unit: "months" }).text()).toContain("/ month");
    expect(mountPlanCard("openai", { validity_days: 3, validity_unit: "months" }).text()).toContain("/ 3 months");
    expect(mountPlanCard("openai", { validity_days: 2, validity_unit: "weeks" }).text()).toContain("/ 2 weeks");
    expect(mountPlanCard("openai", { validity_days: 30, validity_unit: "day" }).text()).toContain("/ 30 days");
  });

  it("displays CNY for plans regardless of legacy currency metadata", () => {
    const cnyPlan = mountPlanCard("openai", { currency: "CNY", original_price: 20 }).text();

    expect(cnyPlan).toContain("¥10.00CNY");
    expect(cnyPlan).toContain("¥20.00 CNY");
    expect(mountPlanCard("openai", { currency: "USD" }).text()).toContain("¥10.00CNY");
    expect(mountPlanCard("openai", { currency: "" }).text()).toContain("¥10.00CNY");
  });

  it.each([
    ["long Chinese", "企业全球加速专业订阅套餐（含高级模型与优先支持）"],
    ["long English", "Enterprise Global Acceleration Subscription with Priority Support"],
    ["unbroken token", "EnterpriseGlobalAccelerationSubscriptionWithPrioritySupport1234567890"],
  ])("keeps the full %s plan title accessible in a bounded two-line area", (_label, name) => {
    const wrapper = mountPlanCard("openai", { name });
    const title = wrapper.get("h3");

    expect(title.text()).toBe(name);
    expect(title.attributes("title")).toBe(name);
    // Two lines at most, and the whole name in the title: the band never grows with the name, and nothing is lost.
    expect(title.get("span").classes()).toContain("line-clamp-2");
    expect(title.get("span").classes()).not.toContain("truncate");
  });

  it("keeps title, badge, price, description, and purchase action in separate bounded regions", () => {
    const wrapper = mountPlanCard("openai", {
      name: "Enterprise Global Acceleration Subscription with Priority Support",
      price: 123.45,
      currency: "USD",
      description: "Includes advanced models and priority support.",
    });
    const [title, figure, ...rest] = wrapper.findAll("article > *");
    const floor = rest.at(-1)!;

    expect(title.element.tagName).toBe("H3");
    expect(title.text()).toBe("Enterprise Global Acceleration Subscription with Priority Support");
    expect(figure.get("strong").text()).toBe("¥123.45");
    expect(figure.findAll("p").map((line) => line.text())).toEqual([
      "OpenAI",
      "CNY / 30 days",
      "Includes advanced models and priority support.",
    ]);
    expect(figure.find("button").exists()).toBe(false);
    expect(floor.get("button").text()).toBe("Subscribe now");
  });

  it("keeps short plan titles compact and aligned", () => {
    const wrapper = mountPlanCard("openai", { name: "Pro", description: "" });
    const title = wrapper.get("h3");

    expect(title.text()).toBe("Pro");
    expect(title.attributes("title")).toBe("Pro");
    expect(wrapper.findAll("article > div:first-of-type p").map((line) => line.text())).toEqual(["OpenAI", "CNY / 30 days"]);
  });

  it("stands on the same rows as the plans beside it, whatever each of them has", () => {
    const base = { group_platform: "openai", validity_days: 30, validity_unit: "day", rate_multiplier: 1, price: 10, description: "" };
    const siblings = [
      { ...base, id: 1, group_id: 1, name: "Small", features: ["Weekly allowance"], weekly_limit_usd: null },
      { ...base, id: 2, group_id: 2, name: "Large", features: ["Weekly allowance", "All text models", "Email support"], weekly_limit_usd: 100, original_price: 20, peak_rate_enabled: true, peak_start: "09:00", peak_end: "18:00", peak_rate_multiplier: 2 },
    ] as unknown as SubscriptionPlan[];
    const [small, large] = siblings.map((plan) => mount(SubscriptionPlanCard, { props: { plan, siblings }, global: { plugins: [i18n, createPinia()] } }));

    for (const card of [small, large]) {
      expect(card.findAll("dl > div")).toHaveLength(3);
      expect(card.findAll("li")).toHaveLength(3);
      expect(card.find('[data-testid="plan-original-price"]').exists()).toBe(true);
    }
    expect(small.get("article").attributes("style")).toBe(large.get("article").attributes("style"));
    expect(small.findAll("li").map((line) => line.text())).toEqual(["Weekly allowance", "", ""]);
    expect(small.get('[data-testid="plan-original-price"]').text()).toBe("");
    expect(small.findAll("dd").map((value) => value.text())).toEqual(["×1", "—", "Unlimited"]);
    expect(large.findAll("dd")[1].text()).toContain("09:00-18:00 ×2");
  });
});
