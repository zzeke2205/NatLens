import LegalDocumentScreen, {
  LegalSection,
} from "@/components/LegalDocumentScreen";

const sections: LegalSection[] = [
  {
    heading: "1. Introduction",
    paragraphs: [
      "These Terms & Conditions govern your access to and use of NatLens, an educational citizen science platform developed as an independent Final Year Project at Universiti Malaysia Sabah (UMS), using Lok Kawi Wildlife Park as its study environment.",
      "NatLens is independently developed and is not an official product, service, or representation of UMS or Lok Kawi Wildlife Park. No official endorsement or affiliation is implied.",
      "By registering for or using NatLens, you agree to these Terms.",
    ],
  },
  {
    heading: "2. Eligibility",
    paragraphs: [
      "Independent account registration is currently restricted to individuals aged 18 and above.",
      "Individuals under 18 must not independently register unless and until an appropriate parent or legal guardian consent process has been implemented and the required consent has been obtained and verified.",
      "You are responsible for providing accurate registration information.",
    ],
  },
  {
    heading: "3. Account Responsibilities",
    paragraphs: [
      "You are responsible for maintaining the confidentiality of your account credentials and for activity carried out through your account.",
      "You must provide accurate information and notify the developer if you believe your account has been accessed without permission.",
      "You must not impersonate another person or misuse another user's account.",
    ],
  },
  {
    heading: "4. Acceptable Use",
    paragraphs: [
      "You must use NatLens for its intended educational, wildlife discovery, and biodiversity engagement purposes.",
      "You must not misuse the application, interfere with its operation, attempt unauthorized access, submit harmful or misleading content, or use its features in a way that violates applicable laws or the rights of others.",
      "You must follow the rules and safety instructions of any physical venue you visit. NatLens does not authorize access to restricted animal or staff areas.",
    ],
  },
  {
    heading: "5. Application Features",
    paragraphs: [
      "NatLens provides features that may include animal information, QR-based animal scanning, ZooDex digital passport collection, missions, tokens, badges, cosmetics, recommendations, and animal exhibit locations and navigation.",
      "Feature availability and content may change as the application is developed and maintained.",
      "Animal information is provided for general educational purposes. It should not be treated as professional veterinary, scientific, or wildlife management advice.",
      "Location information and navigation are provided as guidance. Users should follow venue signage and instructions and remain aware of their surroundings.",
    ],
  },
  {
    heading: "6. Tokens, Rewards and Cosmetics",
    paragraphs: [
      "Tokens, badges, cosmetics, and other digital items are application features and do not represent cash or monetary value.",
      "Missions and reward conditions may be changed or withdrawn as the application evolves.",
      "Any physical rewards are provided personally by the developer and are not provided, sponsored, or guaranteed by Lok Kawi Wildlife Park or UMS.",
      "Rewards are subject to availability and any conditions communicated by the developer.",
    ],
  },
  {
    heading: "7. Intellectual Property",
    paragraphs: [
      "The NatLens application, its design, branding, software, and original materials are owned by or licensed to the developer, unless otherwise stated.",
      "You may use the application for personal, non-commercial purposes. You must not copy, distribute, modify, or commercially exploit protected materials without appropriate permission.",
      "Third-party names, marks, and materials remain the property of their respective owners.",
    ],
  },
  {
    heading: "8. Availability and Changes",
    paragraphs: [
      "NatLens is provided as an independent project and may be updated, suspended, or discontinued without guaranteeing uninterrupted availability.",
      "The developer does not guarantee that every feature will always be available, error-free, or compatible with every device.",
      "These Terms may be updated from time to time. The latest version will be made available through the application.",
    ],
  },
  {
    heading: "9. Disclaimer and Limitation",
    paragraphs: [
      "NatLens is provided on an as-available basis for educational and project purposes.",
      "To the extent permitted by applicable law, the developer is not responsible for losses arising from reliance on inaccurate animal information, unavailable features, or navigation information that may not reflect current venue conditions.",
      "Nothing in these Terms excludes rights or protections that cannot lawfully be excluded under applicable Malaysian law.",
    ],
  },
  {
    heading: "10. Privacy",
    paragraphs: [
      "Your use of NatLens is also governed by the NatLens Privacy Notice, which explains how personal information is collected, used, stored, and handled.",
    ],
  },
  {
    heading: "11. Termination",
    paragraphs: [
      "The developer may restrict or terminate access where an account is used in violation of these Terms or where necessary to protect the application, its users, or its operation.",
      "You may request account deletion by contacting the developer using the contact details below.",
    ],
  },
  {
    heading: "12. Governing Law",
    paragraphs: [
      "These Terms are governed by the laws of Malaysia. Any dispute will be handled in accordance with applicable Malaysian law.",
    ],
  },
  {
    heading: "13. Contact",
    paragraphs: [
      "For questions about these Terms, contact: mhaziqasri3@gmail.com",
      "Operator: Muhammad Haziq B Mohd Asri — Independent Developer of NatLens.",
    ],
  },
];

export default function TermsScreen() {
  return (
    <LegalDocumentScreen
      title="Terms & Conditions"
      subtitle="Please read these terms before using NatLens."
      sections={sections}
    />
  );
}
