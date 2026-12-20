import type { PlatformId } from "../core/index.js";
import type { PlatformSetupGuide } from "./types.js";

export const PLATFORM_SETUP_GUIDES: Record<PlatformId, PlatformSetupGuide> = {
  hostedshop: {
    id: "hostedshop",
    displayName: "HostedShop (SmartWeb, ScanNet, Wannafind, DanDomain)",
    shortDescription: "Automatisk hentning af ordrer og tilbageskrivning af sporing i din webshop.",
    steps: [
      "Log ind i din webshop og opret en adgangsnøgle med adgang til ordrer.",
      "Indtast din webshop-adresse og adgangsnøgle herunder.",
      "Klik på 'Test forbindelse' og vælg EMA Kurer som leveringsmetode i din webshop.",
    ],
    fields: [
      { key: "shopUrl", label: "Din webshop-adresse", placeholder: "https://minwebshop.dk", required: true },
      { key: "accessToken", label: "Adgangsnøgle fra webshoppen", placeholder: "Indsæt din nøgle her", required: true, secret: true },
    ],
    supportsWebhook: true,
    supportsPolling: true,
    supportsTrackingWriteback: true,
  },
  "dandomain-classic": {
    id: "dandomain-classic",
    displayName: "DanDomain Classic",
    shortDescription: "Hent nye ordrer fra DanDomain Classic og send sporingslink tilbage til kunden.",
    steps: [
      "Find din webshop-adresse og API-nøgle i DanDomain Classic-administrationen.",
      "Indtast oplysningerne i felterne herunder.",
      "Klik på 'Test forbindelse' – herefter hentes EMA Kurer-ordrer automatisk.",
    ],
    fields: [
      { key: "shopUrl", label: "Din webshop-adresse", placeholder: "https://minwebshop.dk", required: true },
      { key: "apiKey", label: "Adgangsnøgle", placeholder: "Indsæt din DanDomain-nøgle", required: true, secret: true },
    ],
    supportsWebhook: true,
    supportsPolling: true,
    supportsTrackingWriteback: true,
  },
  shoporama: {
    id: "shoporama",
    displayName: "Shoporama",
    shortDescription: "Send nye Shoporama-ordrer direkte til EMA Kurer og opdater sporing automatisk.",
    steps: [
      "Gå til Indstillinger i Shoporama og opret en adgangsnøgle til ordrer.",
      "Indtast din webshop-adresse og adgangsnøgle herunder.",
      "Klik på 'Test forbindelse' og godkend opsætningen.",
    ],
    fields: [
      { key: "shopUrl", label: "Din Shoporama-adresse", placeholder: "https://minwebshop.dk", required: true },
      { key: "accessToken", label: "Shoporama adgangsnøgle", placeholder: "Indsæt din nøgle her", required: true, secret: true },
    ],
    supportsWebhook: true,
    supportsPolling: true,
    supportsTrackingWriteback: true,
  },
  quickbutik: {
    id: "quickbutik",
    displayName: "Quickbutik",
    shortDescription: "Forbind din Quickbutik og få dine pakker klar til aftenlevering hos EMA Kurer.",
    steps: [
      "Åbn Indstillinger → Integrationer i Quickbutik og kopiér din adgangsnøgle.",
      "Indtast nøglen herunder.",
      "Klik på 'Test forbindelse' for at bekræfte at alt er klar.",
    ],
    fields: [
      { key: "apiKey", label: "Quickbutik adgangsnøgle", placeholder: "Indsæt din nøgle her", required: true, secret: true },
    ],
    supportsWebhook: true,
    supportsPolling: true,
    supportsTrackingWriteback: true,
  },
  ecwid: {
    id: "ecwid",
    displayName: "Ecwid",
    shortDescription: "Vis EMA Kurer direkte i Ecwid-kurven og send ordrer automatisk.",
    steps: [
      "Find dit butiks-ID og din adgangsnøgle i Ecwid-kontrolpanelet.",
      "Indtast oplysningerne herunder og sæt din ønskede fragtpris.",
      "Klik på 'Test forbindelse' – EMA Kurer er nu klar i din Ecwid-butik.",
    ],
    fields: [
      { key: "storeId", label: "Ecwid butiks-ID", placeholder: "f.eks. 12345678", required: true },
      { key: "accessToken", label: "Ecwid adgangsnøgle", placeholder: "Indsæt din nøgle her", required: true, secret: true },
    ],
    supportsWebhook: true,
    supportsPolling: false,
    supportsTrackingWriteback: true,
  },
  squarespace: {
    id: "squarespace",
    displayName: "Squarespace",
    shortDescription: "Hent ordrer fra Squarespace og send sporingslink automatisk til dine kunder.",
    steps: [
      "Gå til Indstillinger → Avanceret i Squarespace og opret en adgangsnøgle til ordrer.",
      "Indsæt adgangsnøglen herunder.",
      "Klik på 'Test forbindelse' for at tjekke at forbindelsen virker.",
    ],
    fields: [
      { key: "accessToken", label: "Squarespace adgangsnøgle", placeholder: "Indsæt din nøgle her", required: true, secret: true },
    ],
    supportsWebhook: true,
    supportsPolling: false,
    supportsTrackingWriteback: true,
  },
  onecom: {
    id: "onecom",
    displayName: "One.com Webshop",
    shortDescription: "Hent automatisk dine One.com-ordrer og opdater dem med EMA Kurer-sporing.",
    steps: [
      "Log ind på din One.com Webshop og kopiér din adgangsnøgle.",
      "Indsæt nøglen i feltet herunder.",
      "Klik på 'Test forbindelse' og du er klar til at sende med EMA Kurer.",
    ],
    fields: [
      { key: "accessToken", label: "One.com adgangsnøgle", placeholder: "Indsæt din nøgle her", required: true, secret: true },
    ],
    supportsWebhook: true,
    supportsPolling: true,
    supportsTrackingWriteback: true,
  },
  dynamicweb: {
    id: "dynamicweb",
    displayName: "DynamicWeb",
    shortDescription: "Forbind DynamicWeb 9 eller 10 med EMA Kurer til automatisk ordrehentning og sporing.",
    steps: [
      "Åbn Indstillinger i DynamicWeb og opret en adgangsnøgle med adgang til ordrer.",
      "Indtast din webshop-adresse og adgangsnøgle herunder.",
      "Klik på 'Test forbindelse' – dine EMA Kurer-ordrer oprettes og spores nu automatisk.",
    ],
    fields: [
      { key: "shopUrl", label: "Din DynamicWeb-adresse", placeholder: "https://minwebshop.dk", required: true },
      { key: "accessToken", label: "DynamicWeb adgangsnøgle", placeholder: "Indsæt din adgangsnøgle", required: true, secret: true },
    ],
    supportsWebhook: true,
    supportsPolling: true,
    supportsTrackingWriteback: true,
  },
  umbraco: {
    id: "umbraco",
    displayName: "Umbraco Commerce",
    shortDescription: "Forbind Umbraco Commerce (og Vendr) direkte til EMA Kurer med automatisk sporing.",
    steps: [
      "Opret en adgangsnøgle i din Umbraco-administration og find dit butiks-ID.",
      "Indtast din webshop-adresse, butiks-ID og adgangsnøgle herunder.",
      "Klik på 'Test forbindelse' for at verificere at EMA Kurer kan hente dine ordrer.",
    ],
    fields: [
      { key: "shopUrl", label: "Din webshop-adresse", placeholder: "https://minwebshop.dk", required: true },
      { key: "storeId", label: "Butiks-ID i Umbraco", placeholder: "f.eks. min-butik", required: false },
      { key: "accessToken", label: "Umbraco adgangsnøgle", placeholder: "Indsæt din adgangsnøgle", required: true, secret: true },
    ],
    supportsWebhook: true,
    supportsPolling: true,
    supportsTrackingWriteback: true,
  },
  nopcommerce: {
    id: "nopcommerce",
    displayName: "nopCommerce",
    shortDescription: "Hent ordrer fra nopCommerce og skriv sporingsnummer direkte tilbage på forsendelsen.",
    steps: [
      "Aktivér ordre-adgang i din nopCommerce-administration og opret en adgangsnøgle.",
      "Indtast din webshop-adresse og adgangsnøgle herunder.",
      "Klik på 'Test forbindelse' – så er din nopCommerce-butik klar til EMA Kurer.",
    ],
    fields: [
      { key: "shopUrl", label: "Din nopCommerce-adresse", placeholder: "https://minwebshop.dk", required: true },
      { key: "accessToken", label: "nopCommerce adgangsnøgle", placeholder: "Indsæt din adgangsnøgle", required: true, secret: true },
    ],
    supportsWebhook: true,
    supportsPolling: true,
    supportsTrackingWriteback: true,
  },
  abicart: {
    id: "abicart",
    displayName: "Abicart",
    shortDescription: "Forbind Abicart (tidl. Textalk Webshop) og få automatisk ordreoverførsel og sporing.",
    steps: [
      "Log ind i Abicart og find dit butiks-ID samt din adgangsnøgle under Indstillinger.",
      "Indtast butiks-ID og adgangsnøgle i felterne herunder.",
      "Klik på 'Test forbindelse' for at tjekke forbindelsen med det samme.",
    ],
    fields: [
      { key: "webshopId", label: "Abicart butiks-ID", placeholder: "f.eks. 12345", required: true },
      { key: "accessToken", label: "Abicart adgangsnøgle", placeholder: "Indsæt din adgangsnøgle", required: true, secret: true },
    ],
    supportsWebhook: true,
    supportsPolling: true,
    supportsTrackingWriteback: true,
  },
  mystore: {
    id: "mystore",
    displayName: "Mystore",
    shortDescription: "Send dine Mystore.no-ordrer til EMA Kurer og opdater sporingen automatisk.",
    steps: [
      "Gå til Kontrolpanel → Integrationer i Mystore og opret en adgangsnøgle.",
      "Indtast dit Mystore-butiksnavn og din adgangsnøgle herunder.",
      "Klik på 'Test forbindelse' – nu er din butik forbundet til EMA Kurer.",
    ],
    fields: [
      { key: "shopName", label: "Dit Mystore-butiksnavn", placeholder: "f.eks. minbutik", required: true },
      { key: "accessToken", label: "Mystore adgangsnøgle", placeholder: "Indsæt din adgangsnøgle", required: true, secret: true },
    ],
    supportsWebhook: true,
    supportsPolling: true,
    supportsTrackingWriteback: true,
  },
  bigcartel: {
    id: "bigcartel",
    displayName: "Big Cartel",
    shortDescription: "Hent nye Big Cartel-ordrer og markér dem som afsendt med EMA Kurer-sporing.",
    steps: [
      "Find dit Big Cartel konto-ID og din adgangsnøgle i din Big Cartel-konto.",
      "Indtast oplysningerne i felterne herunder.",
      "Klik på 'Test forbindelse' for at sikre at EMA Kurer kan hente dine ordrer.",
    ],
    fields: [
      { key: "accountId", label: "Big Cartel konto-ID", placeholder: "f.eks. 987654", required: true },
      { key: "accessToken", label: "Big Cartel adgangsnøgle", placeholder: "Indsæt din adgangsnøgle", required: true, secret: true },
    ],
    supportsWebhook: true,
    supportsPolling: true,
    supportsTrackingWriteback: true,
  },
  shopwired: {
    id: "shopwired",
    displayName: "ShopWired",
    shortDescription: "Forbind din ShopWired-butik til EMA Kurer med automatisk ordre- og sporingsopdatering.",
    steps: [
      "Åbn Apps & Integrationer i ShopWired og kopiér din adgangsnøgle og hemmelige nøgle.",
      "Indtast begge nøgler herunder.",
      "Klik på 'Test forbindelse' – så er din ShopWired-butik klar.",
    ],
    fields: [
      { key: "apiKey", label: "ShopWired adgangsnøgle", placeholder: "Indsæt din nøgle", required: true, secret: true },
      { key: "apiSecret", label: "ShopWired hemmelig nøgle", placeholder: "Indsæt din hemmelige nøgle", required: true, secret: true },
    ],
    supportsWebhook: true,
    supportsPolling: true,
    supportsTrackingWriteback: true,
  },
  thirtybees: {
    id: "thirtybees",
    displayName: "thirty bees",
    shortDescription: "Hent ordrer fra thirty bees og skriv EMA Kurer-sporingsnummer direkte tilbage.",
    steps: [
      "Gå til Avancerede indstillinger → Webservice i thirty bees og opret en nøgle med ordre-adgang.",
      "Indtast din webshop-adresse og webservice-nøgle herunder.",
      "Klik på 'Test forbindelse' for at godkende forbindelsen.",
    ],
    fields: [
      { key: "shopUrl", label: "Din thirty bees-adresse", placeholder: "https://minwebshop.dk", required: true },
      { key: "apiKey", label: "Webservice-nøgle", placeholder: "Indsæt din thirty bees-nøgle", required: true, secret: true },
    ],
    supportsWebhook: true,
    supportsPolling: true,
    supportsTrackingWriteback: true,
  },
  virtuemart: {
    id: "virtuemart",
    displayName: "VirtueMart",
    shortDescription: "Forbind din Joomla/VirtueMart-webshop til EMA Kurer uden besvær.",
    steps: [
      "Opret en adgangsnøgle til ordrer i din Joomla/VirtueMart-administration.",
      "Indtast din webshop-adresse og adgangsnøgle herunder.",
      "Klik på 'Test forbindelse' – herefter hentes ordrer og opdateres med sporing.",
    ],
    fields: [
      { key: "shopUrl", label: "Din Joomla/VirtueMart-adresse", placeholder: "https://minwebshop.dk", required: true },
      { key: "accessToken", label: "Adgangsnøgle", placeholder: "Indsæt din adgangsnøgle", required: true, secret: true },
    ],
    supportsWebhook: true,
    supportsPolling: true,
    supportsTrackingWriteback: true,
  },
  magento1: {
    id: "magento1",
    displayName: "Magento 1",
    shortDescription: "Forbind Magento 1 eller OpenMage med EMA Kurer til automatisk ordrehentning og sporing.",
    steps: [
      "Opret en adgangsnøgle (eller bruger og nøgle) med ordre-adgang i din Magento 1-administration.",
      "Indtast din webshop-adresse og nøgle herunder.",
      "Klik på 'Test forbindelse' for at bekræfte at forbindelsen virker.",
    ],
    fields: [
      { key: "shopUrl", label: "Din Magento 1-adresse", placeholder: "https://minwebshop.dk", required: true },
      { key: "accessToken", label: "Adgangsnøgle", placeholder: "Indsæt din adgangsnøgle", required: true, secret: true },
      { key: "apiUser", label: "Brugernavn (valgfri)", placeholder: "Kun hvis din butik bruger brugernavn + nøgle", required: false },
    ],
    supportsWebhook: true,
    supportsPolling: true,
    supportsTrackingWriteback: true,
  },
};

export function listSetupGuides(): PlatformSetupGuide[] {
  return Object.values(PLATFORM_SETUP_GUIDES);
}
