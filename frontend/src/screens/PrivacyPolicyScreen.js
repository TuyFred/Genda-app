import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Linking,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons, FontAwesome5 } from '@expo/vector-icons';
import { Colors } from '../constants/brand';
import { SUPPORT_PHONE_DISPLAY, SUPPORT_WHATSAPP, SOCIAL_LINKS } from '../constants/brand';
import { useWebLayout } from '../hooks/useWebLayout';

const LAST_UPDATED = '15 September 2026';
const COMPANY = 'ZADOK DIGITAL SOLUTIONS';
const APP_NAME = 'GENDA';
const PACKAGE = 'rw.genda.app';
const WEBSITE = 'https://api.gnitafrica.com';
const SUPPORT_EMAIL = SOCIAL_LINKS.email;

/* ─── small primitives ─────────────────────────────────────── */
function Section({ title, children }) {
  return (
    <View style={s.section}>
      <View style={s.sectionHeader}>
        <View style={s.sectionDot} />
        <Text style={s.sectionTitle}>{title}</Text>
      </View>
      <View style={s.sectionBody}>{children}</View>
    </View>
  );
}

function Para({ children }) {
  return <Text style={s.para}>{children}</Text>;
}

function Bullet({ icon = 'check-circle', color = Colors.primary, children }) {
  return (
    <View style={s.bullet}>
      <MaterialCommunityIcons name={icon} size={16} color={color} style={s.bulletIcon} />
      <Text style={s.bulletText}>{children}</Text>
    </View>
  );
}

function InfoCard({ icon, title, body }) {
  return (
    <View style={s.infoCard}>
      <View style={s.infoCardIcon}>
        <MaterialCommunityIcons name={icon} size={22} color={Colors.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.infoCardTitle}>{title}</Text>
        <Text style={s.infoCardBody}>{body}</Text>
      </View>
    </View>
  );
}

function Divider() {
  return <View style={s.divider} />;
}

/* ─── Tab bar ────────────────────────────────────────────────── */
const TABS = [
  { key: 'en', label: 'English' },
  { key: 'rw', label: 'Kinyarwanda' },
];

/* ═══════════════════════════════════════════════════════════════
   MAIN SCREEN
═══════════════════════════════════════════════════════════════ */
export default function PrivacyPolicyScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const { contentPad, contentMax, isDesktop } = useWebLayout();
  const [lang, setLang] = useState('en');

  const goBack = () => {
    if (navigation?.canGoBack?.()) navigation.goBack();
    else if (navigation?.navigate) navigation.navigate('Landing');
  };

  const openEmail = () =>
    Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=GENDA Privacy Query`).catch(() => {});
  const openWhatsApp = () =>
    Linking.openURL(`https://wa.me/${SUPPORT_WHATSAPP}?text=Hello%20GENDA%20support`).catch(() => {});
  const openTerms = () =>
    Linking.openURL(`${WEBSITE}/terms`).catch(() => {});

  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      {/* ── Header ── */}
      <View style={s.header}>
        <TouchableOpacity style={s.backBtn} onPress={goBack} accessibilityLabel="Go back">
          <MaterialCommunityIcons name="arrow-left" size={22} color={Colors.primary} />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Privacy Policy</Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView
        contentContainerStyle={[
          s.scroll,
          { paddingHorizontal: contentPad, maxWidth: contentMax, alignSelf: 'center', width: '100%' },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Hero banner ── */}
        <View style={s.heroBanner}>
          <View style={s.heroIcon}>
            <MaterialCommunityIcons name="shield-check" size={36} color="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.heroTitle}>Your Privacy Matters</Text>
            <Text style={s.heroSub}>
              {APP_NAME} by {COMPANY}
            </Text>
            <Text style={s.heroDate}>Last updated: {LAST_UPDATED}</Text>
          </View>
        </View>

        {/* ── Language tabs ── */}
        <View style={s.langTabs}>
          {TABS.map((tab) => (
            <TouchableOpacity
              key={tab.key}
              style={[s.langTab, lang === tab.key && s.langTabActive]}
              onPress={() => setLang(tab.key)}
            >
              <Text style={[s.langTabText, lang === tab.key && s.langTabTextActive]}>
                {tab.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* ── Quick summary cards ── */}
        <View style={s.summaryRow}>
          <View style={s.summaryCard}>
            <MaterialCommunityIcons name="map-marker-off" size={24} color={Colors.success} />
            <Text style={s.summaryCardText}>No background{'\n'}location tracking</Text>
          </View>
          <View style={s.summaryCard}>
            <MaterialCommunityIcons name="sale" size={24} color={Colors.danger} />
            <Text style={s.summaryCardText}>We never{'\n'}sell your data</Text>
          </View>
          <View style={s.summaryCard}>
            <MaterialCommunityIcons name="delete-circle" size={24} color={Colors.primary} />
            <Text style={s.summaryCardText}>Delete account{'\n'}anytime</Text>
          </View>
        </View>

        <Divider />

        {lang === 'en' ? <EnglishPolicy openEmail={openEmail} openWhatsApp={openWhatsApp} openTerms={openTerms} /> : <KinyarwandaPolicy openEmail={openEmail} openWhatsApp={openWhatsApp} openTerms={openTerms} />}

        <Divider />

        {/* ── Contact section ── */}
        <Section title="Contact Us About Privacy">
          <Para>
            If you have questions, requests, or complaints about this Privacy Policy or how GENDA
            handles your personal data, please reach us through any of these channels:
          </Para>
          <InfoCard
            icon="email-outline"
            title="Email"
            body={SUPPORT_EMAIL}
          />
          <InfoCard
            icon="whatsapp"
            title="WhatsApp / Phone"
            body={`+${SUPPORT_WHATSAPP} · ${SUPPORT_PHONE_DISPLAY}`}
          />
          <InfoCard
            icon="web"
            title="Website"
            body={WEBSITE}
          />
          <InfoCard
            icon="map-marker"
            title="Country"
            body="Rwanda (Africa)"
          />

          <View style={s.ctaRow}>
            <TouchableOpacity style={s.ctaBtn} onPress={openWhatsApp}>
              <FontAwesome5 name="whatsapp" size={16} color="#fff" brand />
              <Text style={s.ctaBtnText}>WhatsApp Us</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[s.ctaBtn, s.ctaBtnOutline]} onPress={openEmail}>
              <MaterialCommunityIcons name="email" size={16} color={Colors.primary} />
              <Text style={[s.ctaBtnText, s.ctaBtnOutlineText]}>Email Us</Text>
            </TouchableOpacity>
          </View>
        </Section>

        {/* ── Terms link ── */}
        <TouchableOpacity style={s.termsLink} onPress={openTerms}>
          <MaterialCommunityIcons name="file-document-outline" size={16} color={Colors.primary} />
          <Text style={s.termsLinkText}>Read our Terms of Service →</Text>
        </TouchableOpacity>

        <Text style={s.footNote}>
          App package: {PACKAGE} · {COMPANY} · Rwanda © {new Date().getFullYear()}
        </Text>

        <View style={{ height: insets.bottom + 24 }} />
      </ScrollView>
    </View>
  );
}

/* ═══════════════════════════════════════════════════════════════
   ENGLISH POLICY
═══════════════════════════════════════════════════════════════ */
function EnglishPolicy({ openEmail, openWhatsApp, openTerms }) {
  return (
    <>
      <Section title="1. Who We Are">
        <Para>
          GENDA is a motorcycle ride-hailing application operated by{' '}
          <Text style={s.bold}>ZADOK DIGITAL SOLUTIONS</Text>, a technology company based in
          Rwanda. Our platform connects passengers with verified motorcycle (moto) riders across
          Rwanda for safe, affordable, and transparent transport.
        </Para>
        <Para>
          Website: {WEBSITE}{'\n'}
          Support: {SUPPORT_PHONE_DISPLAY}{'\n'}
          Email: {SOCIAL_LINKS.email}
        </Para>
      </Section>

      <Section title="2. What Data We Collect">
        <Para>We collect only what is needed to provide the GENDA service:</Para>

        <Text style={s.subTitle}>Account Information</Text>
        <Bullet>Full name, phone number, and email address</Bullet>
        <Bullet>Hashed (encrypted) password — never stored in plain text</Bullet>
        <Bullet>Profile photo (optional)</Bullet>
        <Bullet>User role: Passenger or Moto Rider</Bullet>

        <Text style={s.subTitle}>Location Data</Text>
        <Bullet icon="map-marker" color={Colors.success}>
          Passenger GPS — collected when you open the booking map, to show nearby riders and calculate the fare
        </Bullet>
        <Bullet icon="map-marker" color={Colors.success}>
          Rider GPS — collected while a rider is On Duty (a persistent notification is shown)
          and during an active trip so the passenger can track progress
        </Bullet>
        <Bullet icon="map-marker-off" color={Colors.danger}>
          We do NOT collect location in the background without the active On Duty notification
        </Bullet>

        <Text style={s.subTitle}>Trip Information</Text>
        <Bullet>Pickup and destination addresses</Bullet>
        <Bullet>Route coordinates, distance, and trip duration</Bullet>
        <Bullet>Fare amount and payment method (cash / MoMo)</Bullet>
        <Bullet>Trip status history (requested, accepted, completed, cancelled)</Bullet>
        <Bullet>Ratings and reviews between passengers and riders</Bullet>

        <Text style={s.subTitle}>Rider Verification Documents</Text>
        <Bullet icon="card-account-details" color={Colors.accent}>
          National ID number and photo
        </Bullet>
        <Bullet icon="card-account-details" color={Colors.accent}>
          Driving licence
        </Bullet>
        <Bullet icon="shield-car" color={Colors.accent}>
          Moto insurance certificate
        </Bullet>
        <Bullet icon="motorbike" color={Colors.accent}>
          Motorcycle details: plate number, brand, model, colour
        </Bullet>
        <Bullet icon="cash" color={Colors.accent}>
          MoMo payment-proof image for monthly rider subscription
        </Bullet>

        <Text style={s.subTitle}>Usage & Support</Text>
        <Bullet>In-app support messages</Bullet>
        <Bullet>SOS / emergency alerts during a trip</Bullet>
        <Bullet>Push notification tokens (for ride alerts)</Bullet>
        <Bullet>App login timestamps (for security)</Bullet>
      </Section>

      <Section title="3. How We Use Your Data">
        <Bullet>Create and secure your GENDA account</Bullet>
        <Bullet>Match passengers with verified nearby riders</Bullet>
        <Bullet>Calculate the fare and show the route before you confirm</Bullet>
        <Bullet>Allow real-time tracking during a trip (both sides)</Bullet>
        <Bullet>Verify rider identity, documents, and subscription status</Bullet>
        <Bullet>Send ride request alerts, status updates, and notifications</Bullet>
        <Bullet>Provide customer support and handle SOS alerts</Bullet>
        <Bullet>Generate trip history reports (Excel / PDF) for users</Bullet>
        <Bullet>Detect fraud, prevent abuse, and enforce our Terms of Service</Bullet>
        <Bullet>Improve app features and fix bugs (aggregate usage data only)</Bullet>
      </Section>

      <Section title="4. How We Share Your Data">
        <Para>
          GENDA shares personal data only when strictly necessary for the ride service:
        </Para>
        <Bullet icon="account" color={Colors.primary}>
          <Text>
            <Text style={s.bold}>Passenger → Rider:</Text> Name, phone, and pickup location during
            an active trip
          </Text>
        </Bullet>
        <Bullet icon="motorbike" color={Colors.primary}>
          <Text>
            <Text style={s.bold}>Rider → Passenger:</Text> Name, phone, plate number, motorcycle
            details, and live GPS during an active trip
          </Text>
        </Bullet>
        <Bullet icon="shield-account" color={Colors.primary}>
          <Text>
            <Text style={s.bold}>Admins:</Text> ZADOK DIGITAL SOLUTIONS staff can view rider
            verification documents and payment proofs for approval
          </Text>
        </Bullet>
        <Para style={s.highlight}>
          ⚠ We do NOT sell personal data to any third party. We do NOT use advertising IDs or share
          data with ad networks. We do NOT use your data for any purpose not listed here.
        </Para>
      </Section>

      <Section title="5. Location Data in Detail">
        <Para>
          GENDA uses location in two ways:
        </Para>
        <View style={s.locationCard}>
          <Text style={s.locationCardTitle}>📍 Passengers</Text>
          <Text style={s.locationCardBody}>
            Your device GPS is used only when you open the map or booking screen. Once you leave
            the booking flow, your location is no longer tracked. We store your last confirmed
            pickup coordinates for the active trip.
          </Text>
        </View>
        <View style={s.locationCard}>
          <Text style={s.locationCardTitle}>🏍️ Riders (On Duty)</Text>
          <Text style={s.locationCardBody}>
            When a rider activates "On Duty", the app shows a permanent foreground notification
            (required by Google Play policy) and tracks GPS every few seconds. This is how
            passengers can see you on the map. Going "Off Duty" stops all location tracking
            immediately. We update your stored coordinates in the database for nearby matching;
            we do not record every GPS ping permanently.
          </Text>
        </View>
      </Section>

      <Section title="6. Data Retention">
        <Bullet>Account data: kept while your account is active</Bullet>
        <Bullet>Trip records: kept for safety and dispute resolution</Bullet>
        <Bullet>Rider documents: kept while the rider is registered</Bullet>
        <Bullet>Support messages: kept for 12 months</Bullet>
        <Bullet>
          After account deletion, anonymous aggregated statistics may be retained. Your name,
          phone, email, and profile photo are permanently deleted within 30 days.
        </Bullet>
      </Section>

      <Section title="7. Your Rights">
        <Para>You have the right to:</Para>
        <Bullet icon="eye-outline">Access the personal data we hold about you</Bullet>
        <Bullet icon="pencil-outline">Correct inaccurate data in your Profile screen</Bullet>
        <Bullet icon="delete-outline">
          Delete your account — tap Profile → Delete my account. We will delete your personal data
          within 30 days.
        </Bullet>
        <Bullet icon="download-outline">
          Export your trip data — use the Excel / PDF buttons in Trip History
        </Bullet>
        <Bullet icon="hand-back-right-outline">
          Withdraw consent — go Off Duty (riders) or close the booking map (passengers) to stop
          location collection at any time
        </Bullet>
        <Para>
          To exercise any right or submit a data request, contact us by WhatsApp or email (links
          at the bottom of this page).
        </Para>
      </Section>

      <Section title="8. Data Security">
        <Bullet icon="lock">Passwords are hashed with bcrypt — never stored in plain text</Bullet>
        <Bullet icon="lock-check">All API communication uses HTTPS (TLS)</Bullet>
        <Bullet icon="database-lock">
          Database access is restricted to authorised server processes only
        </Bullet>
        <Bullet icon="cellphone-key">
          JWT tokens expire and are invalidated on logout
        </Bullet>
        <Bullet icon="upload-lock">
          Uploaded documents are stored in a protected directory, not publicly accessible
        </Bullet>
        <Para>
          While we take security seriously, no system is 100% secure. If you discover a
          vulnerability, please report it to {SOCIAL_LINKS.email}.
        </Para>
      </Section>

      <Section title="9. Children's Privacy">
        <Para>
          GENDA is intended for users aged 18 and above. We do not knowingly collect personal data
          from anyone under 18. If you believe a minor has created an account, please contact us
          immediately and we will delete it promptly.
        </Para>
      </Section>

      <Section title="10. Third-Party Services">
        <Para>GENDA uses the following third-party services:</Para>
        <InfoCard
          icon="map"
          title="OpenStreetMap / Leaflet"
          body="Map display on web. No personal data is sent to OSM."
        />
        <InfoCard
          icon="google-maps"
          title="Google Maps (optional)"
          body="Distance/ETA calculations when enabled. Subject to Google's privacy policy."
        />
        <InfoCard
          icon="email-fast"
          title="Brevo (formerly Sendinblue)"
          body="Transactional email for account verification and trip receipts. Your email may be processed by Brevo."
        />
        <InfoCard
          icon="bell"
          title="Expo / Firebase Cloud Messaging"
          body="Push notifications for ride alerts. A device token is stored and linked to your account."
        />
      </Section>

      <Section title="11. Cookies & Local Storage">
        <Para>
          The GENDA web app ({WEBSITE}) uses browser local storage to store your authentication
          token and language preference. We do not use tracking cookies, analytics cookies, or
          third-party ad cookies. No cookie consent banner is required.
        </Para>
      </Section>

      <Section title="12. Changes to This Policy">
        <Para>
          We may update this Privacy Policy as the app evolves. When we make significant changes,
          we will update the "Last updated" date at the top of this page. Continued use of GENDA
          after an update means you accept the revised policy. For major changes affecting your
          rights, we will notify you through the app or by email.
        </Para>
      </Section>
    </>
  );
}

/* ═══════════════════════════════════════════════════════════════
   KINYARWANDA POLICY
═══════════════════════════════════════════════════════════════ */
function KinyarwandaPolicy({ openEmail, openWhatsApp }) {
  return (
    <>
      <Section title="1. Utuye hehe">
        <Para>
          GENDA ni porogaramu ya telefone ikoreshwa na{' '}
          <Text style={s.bold}>ZADOK DIGITAL SOLUTIONS</Text>, ikigo cy'ikoranabuhanga gishinzwe
          u Rwanda. Serivisi yacu ihuriza abagenzi n'abashoferi ba moto bafite uruhushya, mu
          bunyakuri, ubucuruzi bugaragara.
        </Para>
        <Para>
          Urubuga: {WEBSITE}{'\n'}
          Telefoni: {SUPPORT_PHONE_DISPLAY}{'\n'}
          Imeli: {SOCIAL_LINKS.email}
        </Para>
      </Section>

      <Section title="2. Amakuru tuhuza">
        <Text style={s.subTitle}>Amakuru y'konti</Text>
        <Bullet>Amazina yuzuye, numero ya telefoni, na imeli</Bullet>
        <Bullet>Ijambo ry'ibanga ryashyizwe mu mfumo isigaye (ntirihigurwa)</Bullet>
        <Bullet>Ifoto y'umwirondoro (ntibisabwa)</Bullet>
        <Bullet>Uruhare: Umugenzi cyangwa Umushoferi wa Moto</Bullet>

        <Text style={s.subTitle}>Amakuru y'aho uri (GPS)</Text>
        <Bullet icon="map-marker" color={Colors.success}>
          GPS y'umugenzi — ihurizwa igihe ukoresha ikarita y'igitabo
        </Bullet>
        <Bullet icon="map-marker" color={Colors.success}>
          GPS y'umushoferi — ihurizwa igihe ari "Ku murimo" na igihe urugendo rurimo gukorwa
        </Bullet>
        <Bullet icon="map-marker-off" color={Colors.danger}>
          Ntiduhuza GPS mu bibi (background) udafite imenyesha rigaragara
        </Bullet>

        <Text style={s.subTitle}>Amakuru y'urugendo</Text>
        <Bullet>Aho ugenda na aho ujya</Bullet>
        <Bullet>Inzira, intera, n'igihe cy'urugendo</Bullet>
        <Bullet>Agaciro k'urugendo n'uburyo bwo kwishyura (Cash / MoMo)</Bullet>
        <Bullet>Amanota n'ibitekerezo</Bullet>

        <Text style={s.subTitle}>Impapuro z'uruhushya rw'umushoferi</Text>
        <Bullet icon="card-account-details" color={Colors.accent}>
          Indangamuntu n'ifoto yayo
        </Bullet>
        <Bullet icon="card-account-details" color={Colors.accent}>
          Uruhushya rwo gutwara
        </Bullet>
        <Bullet icon="shield-car" color={Colors.accent}>
          Indangagaciro ya Moto, insure, nimero y'indangamushinga
        </Bullet>
        <Bullet icon="cash" color={Colors.accent}>
          Ifoto ya MoMo payment yemeza kwishyura igabonwa rya buri kwezi
        </Bullet>
      </Section>

      <Section title="3. Uburyo twakoresha amakuru">
        <Bullet>Gufungura no gukingira konti yawe</Bullet>
        <Bullet>Guhuza abagenzi n'abashoferi ba moto bari hafi</Bullet>
        <Bullet>Kubara igiciro cy'urugendo no kwerekana inzira mbere y'uko wimakaza</Bullet>
        <Bullet>Gukurikirana urugendo mu gihe nyacyo (inzira zombi)</Bullet>
        <Bullet>Kwemeza umushoferi — impapuro n'uburenganzira bwo gutwara</Bullet>
        <Bullet>Kohereza imenyesha ry'urugendo na mfashanyigisho</Bullet>
        <Bullet>Gufasha abakiriya no gukurikirana amakuru ya SOS</Bullet>
        <Bullet>Gusohora amakuru y'ingendo mu buryo bwa Excel cyangwa PDF</Bullet>
      </Section>

      <Section title="4. Uburyo amakuru asangirwa">
        <Bullet icon="account" color={Colors.primary}>
          Umugenzi abona amazina, telefoni, na GPS y'umushoferi mu gihe cy'urugendo
        </Bullet>
        <Bullet icon="motorbike" color={Colors.primary}>
          Umushoferi abona amazina, telefoni, na Pickup ya mugenzi
        </Bullet>
        <Bullet icon="shield-account" color={Colors.primary}>
          Abayobozi ba ZADOK DIGITAL SOLUTIONS bareba impapuro z'uruhushya no kwishyura
        </Bullet>
        <Para style={s.highlight}>
          ⚠ Ntiduhura amakuru yawe na banya batari bo. Ntikoresha ID za matangazo. Ntiduhuriza
          amakuru yawe na ba nyir'amakurusisho.
        </Para>
      </Section>

      <Section title="5. Uburenganzira bwawe">
        <Bullet icon="eye-outline">Kureba amakuru yawe tubitse</Bullet>
        <Bullet icon="pencil-outline">Guhindura amakuru atariyo muri Profil yawe</Bullet>
        <Bullet icon="delete-outline">
          Gusiba konti yawe — Profil → Siba konti yange. Amakuru yawe azasibwa mu minsi 30.
        </Bullet>
        <Bullet icon="download-outline">
          Gukuramo amakuru y'ingendo (Excel / PDF) mu nyandiko z'ingendo
        </Bullet>
        <Bullet icon="hand-back-right-outline">
          Guhagarika gukusanywa GPS — jya "Off Duty" (umushoferi) cyangwa funga ikarita (umugenzi)
        </Bullet>
      </Section>

      <Section title="6. Uburinzi bw'ibanga">
        <Bullet icon="lock">Amagambo y'ibanga ashyirwa mu mfumo ya bcrypt</Bullet>
        <Bullet icon="lock-check">Itumanaho ryose rikoreshwa HTTPS (TLS)</Bullet>
        <Bullet icon="database-lock">Ububiko bw'amakuru burindwa kure y'abatukanyi</Bullet>
        <Bullet icon="cellphone-key">JWT tokens zirangira kandi zihagarikwa iyo usohotse</Bullet>
      </Section>

      <Section title="7. Abana">
        <Para>
          GENDA ikoreshwa n'abantu bafite nibura imyaka 18. Ntiduhuza amakuru y'abana bari munsi
          y'imyaka 18 mu bwenge. Niba utekereza ko umwana afunguye konti, twandikire ako kanya
          kandi tuzasiba konti.
        </Para>
      </Section>

      <Section title="8. Impinduka muri iyi politiki">
        <Para>
          Dushobora guhindura iyi Politiki y'Ibanga igihe ikoranabuhanga ryacu rikomeje gutera
          imbere. Igihe tubigenze, tuzavugurura itariki "Ivuguruwe bwa nyuma" iri hejuru y'iyi
          paji. Gukomeza gukoresha GENDA nyuma yo guhindurwa bisobanura ko wemeye politiki nshya.
        </Para>
      </Section>
    </>
  );
}

/* ═══════════════════════════════════════════════════════════════
   STYLES
═══════════════════════════════════════════════════════════════ */
const s = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  backBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: Colors.primarySoft,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: Colors.onSurface,
    letterSpacing: 0.3,
  },
  scroll: {
    paddingTop: 16,
    paddingBottom: 48,
  },

  /* hero */
  heroBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    backgroundColor: Colors.primary,
    borderRadius: 20,
    padding: 20,
    marginBottom: 16,
  },
  heroIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: { fontSize: 18, fontWeight: '800', color: '#fff' },
  heroSub: { fontSize: 12, color: 'rgba(255,255,255,0.8)', marginTop: 2 },
  heroDate: { fontSize: 11, color: 'rgba(255,255,255,0.65)', marginTop: 4 },

  /* lang tabs */
  langTabs: {
    flexDirection: 'row',
    backgroundColor: Colors.background,
    borderRadius: 12,
    padding: 4,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  langTab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 10,
  },
  langTabActive: { backgroundColor: Colors.primary },
  langTabText: { fontSize: 13, fontWeight: '600', color: Colors.muted },
  langTabTextActive: { color: '#fff', fontWeight: '700' },

  /* summary cards */
  summaryRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16,
  },
  summaryCard: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderRadius: 14,
    padding: 12,
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    ...Platform.select({
      web: { boxShadow: '0 2px 8px rgba(0,0,0,0.05)' },
      default: { elevation: 1 },
    }),
  },
  summaryCardText: {
    fontSize: 11,
    color: Colors.onSurface,
    textAlign: 'center',
    fontWeight: '600',
    lineHeight: 15,
  },

  /* section */
  section: {
    marginBottom: 8,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 14,
  },
  sectionDot: {
    width: 4,
    height: 20,
    borderRadius: 2,
    backgroundColor: Colors.primary,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: Colors.onSurface,
    flex: 1,
  },
  sectionBody: {
    paddingLeft: 14,
    paddingBottom: 8,
  },

  para: {
    fontSize: 13.5,
    color: Colors.onSurface,
    lineHeight: 21,
    marginBottom: 10,
  },
  bold: { fontWeight: '700' },
  subTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.primary,
    marginTop: 12,
    marginBottom: 6,
  },
  highlight: {
    backgroundColor: 'rgba(229,72,77,0.08)',
    borderRadius: 10,
    padding: 12,
    marginTop: 10,
    fontSize: 13,
    color: Colors.danger,
    lineHeight: 20,
  },

  /* bullet */
  bullet: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 7,
  },
  bulletIcon: { marginTop: 2, flexShrink: 0 },
  bulletText: { flex: 1, fontSize: 13.5, color: Colors.onSurface, lineHeight: 20 },

  /* info card */
  infoCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    backgroundColor: Colors.surface,
    borderRadius: 12,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  infoCardIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  infoCardTitle: { fontSize: 12, fontWeight: '700', color: Colors.muted, marginBottom: 2 },
  infoCardBody: { fontSize: 13.5, color: Colors.onSurface, lineHeight: 20 },

  /* location card */
  locationCard: {
    backgroundColor: Colors.surface,
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderLeftWidth: 3,
    borderLeftColor: Colors.primary,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  locationCardTitle: { fontSize: 14, fontWeight: '700', color: Colors.onSurface, marginBottom: 6 },
  locationCardBody: { fontSize: 13, color: Colors.onSurface, lineHeight: 20 },

  /* divider */
  divider: {
    height: 1,
    backgroundColor: Colors.border,
    marginVertical: 16,
  },

  /* CTA buttons */
  ctaRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  ctaBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.whatsapp,
    borderRadius: 12,
    paddingVertical: 13,
  },
  ctaBtnOutline: {
    backgroundColor: Colors.primarySoft,
  },
  ctaBtnText: { fontSize: 14, fontWeight: '700', color: '#fff' },
  ctaBtnOutlineText: { color: Colors.primary },

  /* terms link */
  termsLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    justifyContent: 'center',
    paddingVertical: 14,
  },
  termsLinkText: { fontSize: 14, fontWeight: '600', color: Colors.primary },

  /* foot note */
  footNote: {
    fontSize: 11,
    color: Colors.muted,
    textAlign: 'center',
    lineHeight: 16,
    marginTop: 4,
  },
});
