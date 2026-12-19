declare namespace App {
  interface Locals {
    theme?: import('./lib/themes/types').ResolvedTheme;
    publicPage?: import('./lib/public-extensions').PublicPage;
  }
}
