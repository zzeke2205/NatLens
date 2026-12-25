import LegalDocumentScreen, {
  LegalSection,
} from "@/components/LegalDocumentScreen";

const sections: LegalSection[] = [
  {
    heading: "1. Introduction",
    paragraphs: [
      "This Privacy Notice explains how NatLens handles personal information when you use the application.",
      "NatLens is an independent Final Year Project developed at Universiti Malaysia Sabah (UMS), using Lok Kawi Wildlife Park as its study environment. It is not an official application or service of UMS or Lok Kawi Wildlife Park.",
      "Operator: Muhammad Haziq B Mohd Asri — Independent Developer of NatLens.",
    ],
  },
  {
    heading: "2. Eligibility",
    paragraphs: [
      "Independent account registration is currently restricted to individuals aged 18 and above.",
      "Individuals under 18 must not independently register unless and until an appropriate parent or legal guardian consent process has been implemented and the required consent has been obtained and verified.",
    ],
  },
  {
    heading: "3. Information We Collect",
    paragraphs: [
      "Account information may include your username, email address, and profile information.",
      "Application activity may include animal discoveries, QR scanning records, ZooDex collection progress, mission activity, token balances, badges, cosmetics, and reward-related records.",
      "Information is handled to provide the application's features, maintain accounts, and support application operation.",
    ],
  },
  {
    heading: "4. Location Information",
    paragraphs: [
      "NatLens may request access to your device's location when you first open the application.",
      "If you grant permission, location access is used to support the map and animal-related navigation features.",
      "GPS coordinates are processed on your device and are not intentionally saved to the NatLens Supabase database. You can manage location permission through your device settings.",
    ],
  },
  {
    heading: "5. How We Use Information",
    paragraphs: [
      "Information is used to create and manage accounts, provide application features, maintain ZooDex and mission progress, manage rewards and cosmetics, and support application security and operation.",
      "Information may also be used to respond to support requests and account deletion requests.",
    ],
  },
  {
    heading: "6. Storage and Service Providers",
    paragraphs: [
      "NatLens uses Supabase as its backend infrastructure for authentication, database services, and file or image storage.",
      "The NatLens Supabase project is hosted in the Singapore region.",
      "Information stored through these services is subject to the relevant service provider's infrastructure and security practices.",
    ],
  },
  {
    heading: "7. Analytics, Tracking and Advertising",
    paragraphs: [
      "At the time of this Notice, NatLens does not use separate analytics, behavioural tracking, crash-reporting, push-notification, advertising-tracking, or tracking-cookie services.",
      "If these practices change, this Notice will be updated accordingly.",
    ],
  },
  {
    heading: "8. Sharing of Information",
    paragraphs: [
      "NatLens does not sell or rent personal information.",
      "Information may be processed by Supabase as part of providing the application's backend services.",
      "Information may also be disclosed where required by applicable law or where necessary to protect the application and its users.",
    ],
  },
  {
    heading: "9. Data Retention and Account Deletion",
    paragraphs: [
      "Information is retained as necessary to provide the application and maintain related records.",
      "Account deletion is not currently available as a self-service feature within NatLens.",
      "To request account deletion, contact mhaziqasri3@gmail.com. Requests will be handled by the developer.",
    ],
  },
  {
    heading: "10. Data Security",
    paragraphs: [
      "Reasonable measures are used to protect information handled by NatLens. However, no electronic storage or transmission method can be guaranteed to be completely secure.",
      "You should keep your account credentials confidential and avoid sharing access to your account.",
    ],
  },
  {
    heading: "11. Your Rights",
    paragraphs: [
      "Where applicable, you may request access to or correction of your personal information and may request account deletion by contacting the developer.",
      "NatLens aims to handle personal information in accordance with applicable Malaysian privacy requirements, including the Personal Data Protection Act 2010 (PDPA), where applicable.",
    ],
  },
  {
    heading: "12. Changes to This Notice",
    paragraphs: [
      "This Privacy Notice may be updated as NatLens develops. The latest version will be made available through the application, together with its updated date.",
    ],
  },
  {
    heading: "13. Contact",
    paragraphs: [
      "For privacy questions, data requests, or account deletion requests, contact: mhaziqasri3@gmail.com",
      "Operator: Zeke — Independent Developer of NatLens.",
    ],
  },
];

export default function PrivacyScreen() {
  return (
    <LegalDocumentScreen
      title="Privacy Notice"
      subtitle="This notice explains how NatLens handles your information."
      sections={sections}
    />
  );
}
