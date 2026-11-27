## Layouts

Vue layout components for routed pages live here.

`default.vue` is the production shell for the storefront and account surfaces:
mini header, main header, route content, footer, and the shared background
treatment. Add alternate layouts only when a page genuinely needs a different
public structure.

Any layout change should be checked against desktop and mobile rendering,
because this shell controls the sticky navigation, footer contrast, and page
spacing across the site.
