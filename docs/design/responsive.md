# Responsive verification

The browser suite navigates each implemented workspace at 320×568, 375×812, 430×932, 768×1024, 1024×768, 1280×800, 1920×1080 and 2560×1440. It compares document width with viewport width. Technical tables scroll inside their own container. Customer portal routes are checked independently. Actual measurements and screenshot files are recorded under docs/testing/.

The suite also opens the command palette with Ctrl+K, uses mobile navigation, changes themes, operates the seven-stage mission wizard and runs axe on the mobile dashboard. These checks cover specified interactions. A comprehensive manual WCAG conformance audit remains pending.
