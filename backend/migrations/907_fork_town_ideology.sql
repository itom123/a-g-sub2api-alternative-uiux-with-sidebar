-- 事件 between towns (stage 5, engine ag-town-21). Additive only: never rewrites 903–906, Town saves or the usage ledger.
-- The player's answers to the campaign's events, 平反 for the 牛棚 and their own stance are orders like the others
-- (town/src/events.ts settles them); widening the kinds keeps every row already stored valid.
ALTER TABLE town_commands DROP CONSTRAINT IF EXISTS town_commands_kind_check;
ALTER TABLE town_commands ADD CONSTRAINT town_commands_kind_check
    CHECK (kind IN ('edit', 'switch', 'policy', 'handback', 'repair', 'respond', 'rehabilitate', 'stance'));

-- What the region hands a town for its next engine call, written by the region tick: the pull of the towns it is
-- linked with (their mean 派性 and 热度) and the day's raids (武斗) from hostile towns. Null until the first tick.
ALTER TABLE towns ADD COLUMN IF NOT EXISTS ideology_inputs JSONB CHECK (ideology_inputs IS NULL OR jsonb_typeof(ideology_inputs) = 'object');
