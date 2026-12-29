import Sheet from "./Sheet";

// What the app stores and sends, in plain words. Keep it true: update it (and Apple's PrivacyInfo.xcprivacy and App Privacy
// answers, and the website's site/privacy.html) whenever the app starts storing something new or talking to another service.
export default function Privacy({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title="privacy policy" onClose={onClose} className="privacy">
      <div className="privacy-text">
        <p className="note">Last updated December 29, 2026</p>
        <p>Snaccurate is a food diary. It has no ads and no tracking, and your information is never sold.</p>
        <h3>what's saved to your account</h3>
        <ul>
          <li>Your email address, to sign you in and send account emails.</li>
          <li>What you log or enter: foods and amounts, meals you save, foods you add, goals, setup answers and, if you turn it on, your weight.</li>
        </ul>
        <p>This is stored with Supabase, the service that runs Snaccurate's database and sign-in. It's used only to run the app for you. Your password is stored scrambled, so nobody can read it.</p>
        <p>Account emails, like confirming your address or resetting your password, are delivered by Resend, which receives your email address to send them.</p>
        <h3>what's sent when you look up a food</h3>
        <p>When you search or scan a barcode, the words or barcode number go to Open Food Facts, a public food database, along with technical details any website receives, such as your IP address. Your name, email and diary aren't sent.</p>
        <h3>what stays on your phone</h3>
        <ul>
          <li>Photos of nutrition labels. They're read on your phone and never uploaded.</li>
          <li>The barcode camera's picture, and choices like dark mode and reminders.</li>
        </ul>
        <h3>deleting your information</h3>
        <p>You can remove single entries any time. To delete everything, go to Settings and tap "delete account." That permanently deletes your account and everything saved in it. Copies in routine backups may take a little longer to expire.</p>
        <h3>children</h3>
        <p>Snaccurate isn't meant for children under 13.</p>
        <h3>questions and changes</h3>
        <p>If this policy changes, the new version will appear here with a new date. For questions or requests about your information, email <a href="mailto:hello@snaccurate.com">hello@snaccurate.com</a>.</p>
      </div>
    </Sheet>
  );
}
