# eBay Evo: Progress Stepper accessibility
Link: https://opensource.ebay.com/evo-web/components/progress-stepper/accessibility (opened and read)
Shows: accessibility rules for a stepper.
Ideas taken: (1) exactly one step is current, marked with aria-current="step"; (2) each status icon has an accessible name (complete, current, upcoming) and status is never colour or icon shape alone; (3) the stepper is a list with an accessible name; not focusable unless interactive.
Not taken: eBay's CSS or markup.
Fit: yes, matches our "status never by colour alone" rule.
