# Glaud within AG_>

The current AG interface is the design authority: black and white, Futura/Jost with the existing Chinese fallbacks, square controls, fine rules, and compact tables. This scoped change does not reactivate the dormant whole-site redesign.

## References and adaptation

The local awesome-design-md guides for Linear, ElevenLabs and Vercel informed this plan. Linear contributes dense, scannable rows and contextual actions; ElevenLabs contributes a quiet recording workspace with one obvious upload action; Vercel contributes restrained typographic hierarchy. These are adaptations, not copies of those brands' colors, typography or product layouts.

## Tokens and layout

- Canvas, surfaces and secondary surfaces: `--ag-paper`.
- Text, controls and selected states: `--ag-ink`; inverse controls swap paper and ink.
- Rules and focus outlines: `--ag-rule`, with existing AG focus behavior.
- Secondary text: inherited ink at reduced opacity, subject to legibility checks.
- Spacing: 4/8/12/16/24/32px; no new radii, shadows, gradients or fonts.
- Access management uses AG's TablePageLayout, DataTable, Pagination and confirmation dialog. Members and pending requests have separate tabs and server-side search/pagination. Refused/revoked history is not offered.
- Recordings use a compact upload panel, a searchable library, and a reading pane on desktop. Mobile moves from the library into the transcript with an explicit back control. Status labels reflect actual server states, not simulated progress.
- Transcript text has a readable line length and separated timestamp/speaker columns. Preferences and speaker editing remain secondary, with retention visible beside the library.

## Behavior and review

The existing administrator session grants access without another feature password. Any AG account may request access, including immediately after refusal or removal. Approval remains explicit; the processing queue and file/storage retention remain enforced. Verify keyboard focus, mobile overflow, actual table empty/loading/error states, upload recovery, and transcript/export actions. Reuse the existing light/dark inversion.

Visual review used the actual AG shell in light and dark modes on desktop and phone. The shared table controls keep access management consistent with Users. The library/reader arrangement gives transcripts a clear reading area without adding decorative audio graphics. Review corrected mobile focus scrolling and a queued notice that could remain after completion. The remaining tradeoff is the native file picker: it follows the platform and keeps file selection accessible, rather than introducing a custom drop-zone interaction.
