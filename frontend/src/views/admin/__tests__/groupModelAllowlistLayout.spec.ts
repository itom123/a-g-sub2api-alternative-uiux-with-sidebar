import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { reactive } from "vue";

import ModelAllowlistField from "@/components/admin/group/ModelAllowlistField.vue";
import { createModelAllowlistState } from "../groupModelAllowlist";

vi.mock("vue-i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));

const mountField = (loading = false) => {
  const state = reactive(createModelAllowlistState({ enabled: true, models: [] }));
  state.items = ["model-a", "model-b", "model-*"].map((id, index) => ({ id, selected: index === 0 }));
  const wrapper = mount(ModelAllowlistField, {
    props: { id: "allowlist", modelValue: state, loading },
    global: { stubs: { Icon: true } },
  });
  return { wrapper, state };
};

describe("groups model allowlist layout", () => {
  it("keeps the toolbar and the entry line outside of the scrolling list content", () => {
    const { wrapper } = mountField();
    const list = wrapper.get('[data-testid="model-allowlist-items"]').element;
    const tools = wrapper.get('[data-testid="model-allowlist-tools"]').element;
    const entry = wrapper.get('[data-testid="model-allowlist-entry"]').element;
    expect(list.contains(tools)).toBe(false);
    expect(list.contains(entry)).toBe(false);
    expect(list.querySelectorAll("li")).toHaveLength(3);
  });

  it("selects, inverts, orders and adds entries in place", async () => {
    const { wrapper, state } = mountField();
    const [selectAll, invert] = wrapper.get('[data-testid="model-allowlist-tools"]').findAll("button");
    await invert.trigger("click");
    expect(state.items.map((item) => item.selected)).toEqual([false, true, true]);
    await selectAll.trigger("click");
    expect(state.items.every((item) => item.selected)).toBe(true);

    await wrapper.findAll('[data-testid="model-allowlist-items"] button[aria-label="common.moveItemDown"]')[0].trigger("click");
    expect(state.items.map((item) => item.id)).toEqual(["model-b", "model-a", "model-*"]);

    const input = wrapper.get('[data-testid="model-allowlist-entry"] input');
    await input.setValue("model-b");
    await input.trigger("keydown", { key: "Enter" });
    expect(wrapper.get('[role="alert"]').text()).toBe("admin.groups.modelAllowlist.errors.duplicate");
    await input.setValue("model-c");
    await input.trigger("keydown", { key: "Enter" });
    expect(state.items.at(-1)).toEqual({ id: "model-c", selected: true });
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
  });

  it("shows no tools while the candidates load", () => {
    const { wrapper } = mountField(true);
    expect(wrapper.find('[data-testid="model-allowlist-tools"]').exists()).toBe(false);
    expect(wrapper.text()).toContain("admin.groups.modelAllowlist.loading");
  });
});
