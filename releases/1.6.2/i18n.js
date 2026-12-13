/* Orbit i18n — Greek source strings, English overlay.
 *
 * Design: the app keeps Greek as its source language (so the security audit and
 * the existing tests keep working), and this module translates rendered text
 * nodes + UI attributes when the user picks English. User-authored content is
 * never translated: mark it with data-nt.
 */
import { setLocale } from './core.js';

export const LANGUAGES = Object.freeze([
  { id: 'el', label: 'Ελληνικά', english: 'Greek' },
  { id: 'en', label: 'English', english: 'English' },
]);

let current = 'el';
export const getLanguage = () => current;

const DICT = new Map(Object.entries({
  // Custom recurrence
  'Κάθε πόσα': 'Every how many',
  'Μονάδα': 'Unit',
  'Προσαρμοσμένη…': 'Custom…',
  'ημέρες': 'days',
  'εβδομάδες': 'weeks',
  'μήνες': 'months',
  'χρόνια': 'years',
  'Επανάληψη': 'Repeat',
  // Notes panel
  'Σημειώσεις': 'Notes',
  'Οι σημειώσεις σου': 'Your notes',
  'Μετάβαση στο γεγονός': 'Go to event',
  'Δεν υπάρχουν σημειώσεις ακόμα. Πρόσθεσε μία μέσα σε ένα γεγονός.': 'No notes yet. Add one inside an event.',
  'Το γεγονός δεν υπάρχει πια.': 'That event no longer exists.',
  // Title history
  'Ιστορικό τίτλων & προτάσεις': 'Title history & suggestions',
  'Να θυμάται τίτλους γεγονότων': 'Remember event titles',
  'Σου προτείνει τίτλους καθώς πληκτρολογείς, ακόμα κι αν το γεγονός έχει διαγραφεί': 'Suggests titles as you type, even if the event was deleted',
  'Αποθηκευμένοι τίτλοι': 'Stored titles',
  'Ανενεργό — δεν τηρείται αρχείο': 'Off — nothing is kept',
  'Προτάσεις από το ιστορικό': 'Suggestions from history',
  'Το ιστορικό τίτλων ενεργοποιήθηκε.': 'Title history enabled.',
  'Το ιστορικό τίτλων απενεργοποιήθηκε και διαγράφηκε.': 'Title history disabled and cleared.',
  'Το ιστορικό τίτλων διαγράφηκε.': 'Title history cleared.',

  // Shell / navigation
  'Το ημερολόγιό σου': 'Your calendar',
  'Νέο γεγονός': 'New event',
  'Νέο': 'New',
  'Κατηγορίες': 'Categories',
  'Ερχόμενα': 'Upcoming',
  'Ρυθμίσεις': 'Settings',
  'Τα δεδομένα σου μένουν στη συσκευή. Όλα λειτουργούν offline.': 'Your data stays on this device. Everything works offline.',
  'Μενού': 'Menu',
  'Πλαϊνό μενού': 'Side menu',
  'Προηγούμενο': 'Previous',
  'Επόμενο': 'Next',
  'Σήμερα': 'Today',
  'Αύριο': 'Tomorrow',
  'Χθες': 'Yesterday',
  'Μήνας': 'Month',
  'Εβδομάδα': 'Week',
  'Ημέρα': 'Day',
  'Ατζέντα': 'Agenda',
  'Προβολές': 'Views',
  'Αναζήτηση…': 'Search…',
  'Αναζήτηση γεγονότων': 'Search events',
  'Αναζήτηση': 'Search',
  'Κύρια πλοήγηση': 'Main navigation',
  'Εναλλαγή θέματος': 'Toggle theme',
  'Θέμα: αυτόματο/φωτεινό/σκοτεινό': 'Theme: auto/light/dark',
  'Σάρωση QR συγχρονισμού': 'Scan sync QR',
  'Έλεγχος ενημερώσεων': 'Check for updates',
  'Κλείσιμο': 'Close',
  'Ολοήμερα': 'All-day',
  'Ολοήμερο': 'All-day',
  'Δεν υπάρχουν επόμενα γεγονότα στις επόμενες 30 ημέρες.': 'No upcoming events in the next 30 days.',
  'Δεν υπάρχουν γεγονότα για τις επόμενες 60 ημέρες.': 'No events in the next 60 days.',
  'Εβδομαδιαίο πρόγραμμα': 'Weekly programme',

  // Categories / recurrence / reminders
  'Προσωπικά': 'Personal',
  'Εργασία': 'Work',
  'Υγεία': 'Health',
  'Σημαντικά': 'Important',
  'Άλλα': 'Other',
  'Χωρίς επανάληψη': 'No repeat',
  'Κάθε ημέρα': 'Every day',
  'Κάθε εβδομάδα': 'Every week',
  'Κάθε μήνα': 'Every month',
  'Κάθε χρόνο': 'Every year',
  'Χωρίς υπενθύμιση': 'No reminder',
  'Την ώρα του γεγονότος': 'At the event time',
  '5 λεπτά πριν': '5 minutes before',
  '15 λεπτά πριν': '15 minutes before',
  '30 λεπτά πριν': '30 minutes before',
  '1 ώρα πριν': '1 hour before',
  '1 ημέρα πριν': '1 day before',

  // Event editor / details
  'Επεξεργασία γεγονότος': 'Edit event',
  'Τίτλος': 'Title',
  'π.χ. Οδοντίατρος, Team meeting…': 'e.g. Dentist, Team meeting…',
  'Ολοήμερο γεγονός': 'All-day event',
  'Ημερομηνία': 'Date',
  'Έναρξη': 'Start',
  'Λήξη': 'End',
  'Κατηγορία': 'Category',
  'Χρώμα επισήμανσης': 'Highlight colour',
  'Χρώμα': 'Colour',
  'Αυτόματο χρώμα κατηγορίας': 'Automatic category colour',
  'Τοποθεσία': 'Location',
  'Προαιρετικά': 'Optional',
  'Επανάληψη': 'Repeat',
  'Υπενθύμιση': 'Reminder',
  'Λήξη επανάληψης (προαιρετικά)': 'Repeat until (optional)',
  'Σημειώσεις': 'Notes',
  'Λεπτομέρειες, σύνδεσμοι, υπενθυμίσεις…': 'Details, links, reminders…',
  'Άκυρο': 'Cancel',
  'Αποθήκευση': 'Save',
  'Δημιουργία': 'Create',
  'Λεπτομέρειες': 'Details',
  'Επεξεργασία σειράς': 'Edit series',
  'ICS / σύστημα': 'ICS / system',
  'Διαγραφή': 'Delete',
  'Διαγραφή γεγονότος': 'Delete event',
  'Σίγουρα θέλεις να διαγράψεις το': 'Are you sure you want to delete',
  'Επειδή είναι επαναλαμβανόμενο, διάλεξε αν θα διαγράψεις μόνο αυτή την εμφάνιση ή ολόκληρη τη σειρά.': 'Because it repeats, choose whether to delete only this occurrence or the whole series.',
  'Μόνο αυτή η εμφάνιση': 'Only this occurrence',
  'Ολόκληρη η σειρά': 'The whole series',
  'Οι αλλαγές εφαρμόζονται σε ολόκληρη τη σειρά επανάληψης.': 'Changes apply to the entire recurring series.',
  'Οι αλλαγές αποθηκεύτηκαν.': 'Changes saved.',
  'Το γεγονός δημιουργήθηκε! ✨': 'Event created! ✨',
  'Το γεγονός διαγράφηκε.': 'Event deleted.',
  'Η εμφάνιση διαγράφηκε.': 'Occurrence deleted.',
  'Αναίρεση': 'Undo',

  // Settings
  'Εμφάνιση': 'Appearance',
  'Θέμα': 'Theme',
  'Φωτεινό, σκοτεινό ή αυτόματο': 'Light, dark or automatic',
  'Αυτόματο': 'Automatic',
  'Φωτεινό': 'Light',
  'Σκοτεινό': 'Dark',
  'Γλώσσα': 'Language',
  'Ελληνικά ή Αγγλικά': 'Greek or English',
  'Ώρα 12ώρου': '12-hour clock',
  'π.μ. / μ.μ.': 'am / pm',
  'Η εβδομάδα ξεκινά Δευτέρα': 'Week starts on Monday',
  'Αλλιώς ξεκινά Κυριακή': 'Otherwise it starts on Sunday',
  'Υπενθυμίσεις': 'Reminders',
  'Ειδοποιήσεις συστήματος': 'System notifications',
  'Δεν υποστηρίζονται σε αυτό το browser': 'Not supported in this browser',
  'Χρειάζεται άδεια browser': 'Requires browser permission',
  'Ενεργές': 'Enabled',
  'Ενεργοποίηση': 'Enable',
  'Προεπιλεγμένη υπενθύμιση': 'Default reminder',
  'Για νέα γεγονότα': 'For new events',
  'Οι υπενθυμίσεις εμφανίζονται όσο το Orbit είναι ανοιχτή και όταν το ξανανοίγεις. Για ειδοποιήσεις με κλειστή εφαρμογή, εξήγαγε ICS στο ημερολόγιο του κινητού.': 'Reminders appear while Orbit is open and when you reopen it. For alerts while the app is closed, export ICS to your phone calendar.',
  'Δεδομένα': 'Data',
  'Εξαγωγή backup': 'Export backup',
  'Όλα τα γεγονότα + ρυθμίσεις (JSON)': 'All events + settings (JSON)',
  'Εξαγωγή στο κινητό': 'Export to phone',
  'Για Apple/Google Calendar με alarms': 'For Apple/Google Calendar with alarms',
  'Εισαγωγή': 'Import',
  'JSON backup ή αρχείο ICS': 'JSON backup or ICS file',
  'Συγχρονισμός με QR (offline)': 'QR sync (offline)',
  'Χωρίς server και χωρίς άνοιγμα links. Η λήψη/σάρωση γίνεται από το εικονίδιο scanner στην πάνω μπάρα. Εδώ δημιουργείς μόνο πακέτο αποστολής.': 'No server and no links are opened. Receiving/scanning happens from the scanner icon in the top bar. Here you only create a send package.',
  'Αποστολή σε άλλη συσκευή': 'Send to another device',
  'Δημιουργία προσωρινού QR + κωδικού': 'Create a temporary QR + code',
  'Αποστολή': 'Send',
  'Έλεγχος ασφάλειας & offline': 'Security & offline check',
  'Αυτόματος έλεγχος': 'Automatic check',
  'CSP, cache, integrity, εξωτερικές πηγές': 'CSP, cache, integrity, external sources',
  'Έλεγχος': 'Check',
  'Εφαρμογή & ενημερώσεις': 'App & updates',
  'Ενημέρωση': 'Update',
  'Fallback έκδοση': 'Fallback version',
  'Δεν υπάρχει ακόμη προηγούμενη έκδοση': 'No previous version yet',
  'Επαναφορά': 'Roll back',
  'Πριν από ενημέρωση συνιστάται εξαγωγή JSON backup. Η επαναφορά αλλάζει μόνο τον κώδικα της εφαρμογής, όχι τα γεγονότά σου.': 'Exporting a JSON backup before updating is recommended. Rollback only changes the app code, not your events.',
  'Εισαγωγή backup': 'Import backup',
  'Το αρχείο περιέχει': 'The file contains',
  'γεγονότα. Η εισαγωγή θα αντικαταστήσει όλα τα τρέχοντα δεδομένα.': 'events. Importing will replace all current data.',
  'Κάνε πρώτα εξαγωγή του τρέχοντος backup αν θέλεις να το κρατήσεις.': 'Export your current backup first if you want to keep it.',
  'Αντικατάσταση': 'Replace',
  'Το backup εισήχθη επιτυχώς.': 'Backup imported successfully.',

  // Updates
  'Ενημέρωση Orbit': 'Update Orbit',
  'Η σύνδεση γίνεται μόνο με τη συγκατάθεσή σου.': 'We only connect with your consent.',
  'Το Orbit δεν κάνει αυτόματους ελέγχους ενημερώσεων. Τρέχουσα έκδοση:': 'Orbit never checks for updates automatically. Current version:',
  'Επιτρέπεις πρόσβαση στο internet για να ελέγξουμε αν υπάρχει διαθέσιμη ενημέρωση; Θα συνδεθούμε μόνο στο GitHub Pages του project σου.': 'Allow internet access to check whether an update is available? We will only connect to your project’s GitHub Pages.',
  'Όχι τώρα': 'Not now',
  'Ναι, επιτρέπω & έλεγχος': 'Yes, allow & check',
  'Έλεγχος…': 'Checking…',
  'Λήψη…': 'Downloading…',
  'Νέα έκδοση διαθέσιμη': 'New version available',
  'Βελτιώσεις και διορθώσεις': 'Improvements and fixes',
  'Συνιστάται backup πριν την ενημέρωση.': 'A backup before updating is recommended.',
  'Αργότερα': 'Later',
  'Ενημέρωση τώρα': 'Update now',
  'Η τρέχουσα έκδοση θα παραμείνει αποθηκευμένη ως fallback. Τα γεγονότά σου δεν διαγράφονται.': 'The current version stays stored as a fallback. Your events are not deleted.',
  'Επιστροφή σε προηγούμενη έκδοση': 'Return to a previous version',
  'Θα επιστρέψεις από την': 'You will go back from',
  'στην': 'to',
  'Η προηγούμενη έκδοση είναι αποθηκευμένη στη συσκευή και λειτουργεί offline. Τα γεγονότά σου παραμένουν ως έχουν.': 'The previous version is stored on the device and works offline. Your events stay exactly as they are.',
  'Επαναφορά τώρα': 'Roll back now',

  // Sync
  'Αποστολή συγχρονισμού': 'Send sync package',
  'Δείξε το QR στην άλλη συσκευή και μετά dictate/πληκτρολόγησε τον κωδικό. Το πακέτο λήγει σε 10 λεπτά. Δεν ανοίγει κανένα link.': 'Show the QR to the other device, then read out/type the code. The package expires in 10 minutes. No link is ever opened.',
  'Δημιουργία κρυπτογραφημένου πακέτου…': 'Creating encrypted package…',
  'Κωδικός:': 'Code:',
  'Ισχύει έως': 'Valid until',
  'Αντιγραφή πακέτου': 'Copy package',
  'Αρχείο για PC': 'File for PC',
  'Το πακέτο αντιγράφηκε.': 'Package copied.',
  'Η αντιγραφή δεν υποστηρίζεται εδώ. Χρησιμοποίησε το Αρχείο για PC.': 'Copying is not supported here. Use File for PC instead.',
  'Αν η κάμερα δεν συνεργάζεται, χρησιμοποίησε': 'If the camera does not cooperate, use',
  'και άνοιξε το ίδιο αρχείο στη άλλη συσκευή με': 'and open the same file on the other device with',
  'Φόρτωση αρχείου': 'Load file',
  '. Ο κωδικός παραμένει απαραίτητος.': '. The code is still required.',
  'Λήψη συγχρονισμού': 'Receive sync package',
  'Σκάναρε το QR της άλλης συσκευής. Αν είναι πολλά QR, σκάναρε διαδοχικά μέχρι να ολοκληρωθεί. Μετά βάλε τον κωδικό που εμφανίζει η άλλη συσκευή.': 'Scan the other device’s QR. If there are several, scan them one after another until complete. Then enter the code shown on the other device.',
  'Κάμερα ανενεργή': 'Camera off',
  'Άνοιγμα κάμερας': 'Open camera',
  'Διακοπή': 'Stop',
  'Σάρωση…': 'Scanning…',
  'Αγνοήθηκε εξωτερικό link QR.': 'Ignored an external QR link.',
  'Ή επικόλληση πακέτου/QR': 'Or paste a package/QR',
  'Φόρτωση αρχείου .orbitsync': 'Load .orbitsync file',
  'Κωδικός ξεκλειδώματος': 'Unlock code',
  'π.χ. ABCD-2345': 'e.g. ABCD-2345',
  'Ξεκλείδωμα & έλεγχος': 'Unlock & verify',
  'Έγκυρο πακέτο': 'Valid package',
  'Συγχώνευση': 'Merge',
  'Αντικατάσταση όλων': 'Replace everything',
  'Πακέτο ολοκληρώθηκε. Βάλε τον κωδικό.': 'Package complete. Enter the code.',
  'Το πακέτο ολοκληρώθηκε. Βάλε τον κωδικό.': 'Package complete. Enter the code.',
  'Δεν βρέθηκε έγκυρο πακέτο Orbit στο αρχείο.': 'No valid Orbit package found in the file.',
  'Τα δεδομένα αντικαταστάθηκαν από το πακέτο.': 'Data replaced from the package.',
  'Κλείσιμο': 'Close',
  'Αυτή η συσκευή στέλνει.': 'This device is sending.',
  'Αυτή η συσκευή λαμβάνει.': 'This device is receiving.',
  'θα μεταφερθούν': 'will be transferred',
  'δικά της γεγονότα στην άλλη συσκευή. Στην άλλη συσκευή πάτα': 'of its events to the other device. On the other device press',
  '(εικονίδιο scanner στην πάνω μπάρα).': '(scanner icon in the top bar).',
  'θα φέρει γεγονότα': 'will bring events',
  'από': 'from',
  'την άλλη συσκευή. Αυτή τη στιγμή έχει': 'the other device. It currently has',
  'δικά της γεγονότα που δεν φεύγουν.': 'of its own events that are not sent away.',
  'Δεν υπάρχουν γεγονότα σε αυτή τη συσκευή, άρα το πακέτο θα είναι άδειο. Αν θέλεις να φέρεις γεγονότα': 'This device has no events, so the package will be empty. If you want to bring events',
  'την άλλη συσκευή, κάνε': 'the other device, do',
  'εδώ αντί για Αποστολή.': 'here instead of Send.',
  'Πάρε το πακέτο από την άλλη συσκευή': 'Get the package from the other device',
  'Βάλε τον κωδικό που δείχνει η άλλη συσκευή': 'Enter the code shown on the other device',
  'Ξεκλείδωσε και διάλεξε τι θα γίνει': 'Unlock and choose what happens',
  'Άνοιγμα κάμερας': 'Open camera',
  'Φόρτωση αρχείου': 'Load file',
  'Διακοπή κάμερας': 'Stop camera',
  'Ή επικόλληση πακέτου/QR (προχωρημένο)': 'Or paste a package/QR (advanced)',
  'Στείλε πίσω για αμφίδρομη ενημέρωση': 'Send back for two-way sync',
  'Στείλε πίσω τα δικά σου γεγονότα': 'Send your own events back',
  'Συγχώνευση (ασφαλής)': 'Merge (safe)',
  'Ναι, αντικατάσταση όλων': 'Yes, replace everything',
  'Πίσω': 'Back',
  'Προσοχή.': 'Warning.',
  'Θα διαγραφούν όλα τα': 'All',
  'τοπικά γεγονότα και θα αντικατασταθούν από τα': 'local events will be deleted and replaced by the',
  'του πακέτου. Συνιστάται πρώτα εξαγωγή backup.': 'events in the package. Exporting a backup first is recommended.',
  'Η άλλη συσκευή έχει': 'The other device has',
  'γεγονότα · αυτή η συσκευή έχει': 'events · this device has',
  'Το πακέτο είναι άδειο. Η συγχώνευση δεν θα αλλάξει τίποτα εδώ. Αν θέλεις να στείλεις τα δικά σου γεγονότα στην άλλη συσκευή, κάνε': 'The package is empty. Merging will change nothing here. To send your own events to the other device, do',
  'σε αυτή τη συσκευή μετά το κλείσιμο.': 'on this device after closing.',
  'Ολοκληρώθηκε η λήψη:': 'Receive complete:',
  'γεγονότα ενημερώθηκαν εδώ.': 'events updated here.',
  'Για να ενημερωθεί και η άλλη συσκευή με τα δικά σου γεγονότα, δημιούργησε τώρα ένα QR απάντησης και σκάναρέ το εκεί.': 'To also update the other device with your events, create a reply QR now and scan it there.',
  'Αμφίδρομο:': 'Two-way:',
  'αφού η άλλη συσκευή κάνει λήψη, πάτησε εκεί': 'after the other device receives, press there',
  'και σκάναρε το νέο QR εδώ για να ενημερωθούν και οι δύο συσκευές.': 'and scan the new QR here so both devices update.',
  'Δεν υπάρχει ολοκληρωμένο πακέτο. Σκάναρε ή φόρτωσε πρώτα το QR/αρχείο.': 'No complete package. Scan or load the QR/file first.',
  'Συγχωνεύθηκαν': 'Merged',
  'γεγονότα.': 'events.',

  // In-app updater (1.1.0)
  'Λήψη ενημέρωσης…': 'Downloading update…',
  'Έτοιμο προς εγκατάσταση': 'Ready to install',
  'Εγκατάσταση…': 'Installing…',
  'Η ενημέρωση απέτυχε': 'Update failed',
  'Η λήψη ακυρώθηκε': 'Download cancelled',
  'Προετοιμασία…': 'Preparing…',
  'Ακύρωση λήψης': 'Cancel download',
  'Σμίκρυνση': 'Minimize',
  'Εγκατάσταση τώρα': 'Install now',
  'Δοκίμασε ξανά': 'Try again',
  'Άνοιγμα προόδου ενημέρωσης': 'Open update progress',
  'Απόκρυψη': 'Hide',
  'Ενημέρωση Orbit': 'Orbit update',
  'Η λήψη γίνεται μέσα στο Orbit. Μπορείς να κλείσεις αυτό το πλαίσιο και να βλέπεις την πρόοδο στις ειδοποιήσεις. Στο τέλος η εγκατάσταση ξεκινά με ένα tap.': 'The download happens inside Orbit. You can close this panel and watch progress in your notifications. At the end, installation starts with one tap.',
  'Η λήψη συνεχίζεται στο παρασκήνιο. Πάτα': 'The download continues in the background. Press',
  'για να γίνει ένα βελάκι στη γωνία με ζωντανή πρόοδο.': 'to turn it into a corner arrow with live progress.',
  'Η ενημέρωση κατέβηκε ολόκληρη. Πάτα': 'The update finished downloading. Press',
  'Η λήψη συνεχίζεται. Δες την πρόοδο στις ειδοποιήσεις.': 'The download continues. Watch progress in your notifications.',
  'Η ενημέρωση κατέβηκε. Πάτα την ειδοποίηση για εγκατάσταση.': 'Update downloaded. Tap the notification to install.',
  'Η ενημέρωση κατέβηκε. Πάτα το βελάκι για εγκατάσταση.': 'Update downloaded. Click the arrow to install.',
  'Η εγκατάσταση ξεκίνησε. Τα γεγονότά σου διατηρούνται.': 'Installation started. Your events are preserved.',
  'Χρειάζεται άδεια «Εγκατάσταση άγνωστων εφαρμογών» για το Orbit.': 'Orbit needs the “Install unknown apps” permission.',
  'Η ενημέρωση κατεβαίνει μέσα στην εφαρμογή, με ζωντανή μπάρα προόδου. Τα γεγονότά σου δεν διαγράφονται.': 'The update downloads inside the app with a live progress bar. Your events are not deleted.',
  'Στο Android μπορείς να κλείσεις το πλαίσιο και να παρακολουθείς τη λήψη από τις ειδοποιήσεις. Η εγκατάσταση ξεκινά με ένα tap στο τέλος.': 'On Android you can close the panel and follow the download from your notifications. Installation starts with one tap at the end.',

  // Weekly programme
  'Το πρόγραμμά σου': 'Your programme',
  'Φτιάξε το εβδομαδιαίο πρόγραμμά σου μία φορά και εφάρμοσέ το για όσες εβδομάδες θέλεις. Κάθε μάθημα/μπλοκ μπορεί να έχει δικό του χρώμα.': 'Build your weekly timetable once and apply it for as many weeks as you like. Each lesson/block can have its own colour.',
  'Δεν έχεις προσθέσει μπλοκ ακόμα.': 'You have not added any blocks yet.',
  'Προσθήκη μπλοκ': 'Add block',
  'Επεξεργασία μπλοκ': 'Edit block',
  'Μάθημα / δραστηριότητα': 'Lesson / activity',
  'π.χ. Μαθηματικά, Γυμναστήριο': 'e.g. Maths, Gym',
  'Ημέρα εβδομάδας': 'Day of week',
  'Δευτέρα': 'Monday', 'Τρίτη': 'Tuesday', 'Τετάρτη': 'Wednesday',
  'Πέμπτη': 'Thursday', 'Παρασκευή': 'Friday', 'Σάββατο': 'Saturday', 'Κυριακή': 'Sunday',
  'Εβδομάδες εφαρμογής': 'Weeks to apply',
  'Εφαρμογή στο ημερολόγιο': 'Apply to calendar',
  'Καθαρισμός προγράμματος': 'Clear programme',
  'Καθαρό πρόγραμμα': 'Empty programme',
  'Το πρόγραμμα καθαρίστηκε.': 'Programme cleared.',
  'Αποθηκεύτηκε στο πρόγραμμα.': 'Saved to the programme.',
  'Διαγραφή μπλοκ': 'Delete block',
  'Προεπισκόπηση': 'Preview',
  'μπλοκ': 'blocks',

  // Misc / install / audit
  'Βάλε το Orbit στο κινητό σου': 'Add Orbit to your phone',
  'Εγκατάσταση σαν κανονική εφαρμογή, με offline πρόσβαση.': 'Install like a normal app, with offline access.',
  'Εγκατάσταση': 'Install',
  'Το Orbit εγκαταστάθηκε! 🎉': 'Orbit installed! 🎉',
  'Είσαι ξανά online.': 'You are back online.',
  'Offline mode — το Orbit συνεχίζει κανονικά.': 'Offline mode — Orbit keeps working normally.',
  'Καλώς ήρθες στο Orbit! Πάτα + για το πρώτο σου γεγονός.': 'Welcome to Orbit! Press + for your first event.',
  'Σφάλμα εκκίνησης εφαρμογής.': 'Application startup error.',
  'Χωρίς eval/Function constructor': 'No eval/Function constructor',
  'Στατικός έλεγχος κώδικα': 'Static code check',
  'Ενεργό': 'Active',
  'Λείπει': 'Missing',
  'Όλα τα αρχεία cached': 'All files cached',
  'Τοπική αποθήκευση': 'Local storage',
  'Χωρίς εξωτερικά scripts/styles': 'No external scripts/styles',
  'Μόνο ίδια προέλευση': 'Same origin only',
  'Δεν υποστηρίζεται': 'Not supported',
  'Σφάλμα ελέγχου': 'Check error',
  'Ελέγχει τη σελίδα': 'Controls the page',
  'Δεν ελέγχει ακόμη τη σελίδα': 'Does not control the page yet',
  'γεγονότα': 'events',
  'έλεγχοι OK': 'checks OK',
  'ακόμα': 'more',
  // Sounds & notifications
  'Ήχος ειδοποίησης': 'Alert sound',
  '10 ενσωματωμένοι ήχοι': '10 built-in sounds',
  'Αναπαραγωγή ήχου': 'Play sound',
  'Αν το κινητό είναι σε σίγαση, δεν ακούγεται': 'Silent mode on the phone still applies',
  'Δοκιμή ήχου': 'Test sound',
  'Εισαγωγή ήχου': 'Import sound',
  'Αφαίρεση δικού μου': 'Remove my sound',
  'Ο ήχος εισήχθη.': 'Sound imported.',
  'Ο ήχος δεν μπόρεσε να παίξει. Δοκίμασε άλλη επιλογή.': 'The sound could not play. Try another option.',
  'Δικός μου ήχος': 'My own sound',
  'Σιωπηλό': 'Silent',
  'Chime (προεπιλογή)': 'Chime (default)',
  'Ο ήχος πρέπει να είναι κάτω από 512 KB (σύντομο alert, όχι τραγούδι).': 'The sound must be under 512 KB (a short alert, not a song).',
  'Διάλεξε αρχείο ήχου (wav, mp3, ogg, m4a).': 'Choose an audio file (wav, mp3, ogg, m4a).',
  'Δεν διαβάστηκε το αρχείο.': 'The file could not be read.',

  // Updates
  'Προετοιμασία…': 'Preparing…',
  'Εγκατάσταση…': 'Installing…',
  'Ολοκληρώθηκε': 'Completed',
  'Άνοιγμα λήψης…': 'Opening download…',
  'Έγινε λήψη': 'Downloaded',
  'Δοκίμασε ξανά': 'Try again',
  'Η εφαρμογή θα κατεβάσει το νέο αρχείο εγκατάστασης. Τα γεγονότά σου δεν διαγράφονται.': 'The app will download the new installer. Your events are not deleted.',
  'Στο Android η εγκατάσταση ολοκληρώνεται από τον browser. Θα ανοίξει η σελίδα λήψης του νέου APK.': 'On Android the installation is completed by the browser. The new APK download page will open.',
  'Αυτό το build δεν έχει ρυθμισμένο GitHub Pages URL, οπότε δεν μπορεί να βρει ενημερώσεις. Ξαναχτίσε το native app από το τελευταίο workflow.': 'This build has no GitHub Pages URL configured, so it cannot find updates. Rebuild the native app from the latest workflow.',
  'Λείπει το repo από το build config.': 'The repo is missing from the build config.',
  'Η κάμερα έκλεισε.': 'The camera was closed.',
  'Η κάμερα δεν ήταν ανοιχτή.': 'The camera was not open.',
  'Διακοπή κάμερας': 'Stop camera',
  'Ένα QR αρκεί — δείξε το στην άλλη συσκευή': 'One QR is enough — show it to the other device',
  '⏸ Παύση εναλλαγής': '⏸ Pause rotation',
  '▶ Αυτόματη εναλλαγή': '▶ Auto rotation',
  'Ο κωδικός αλλάζει κάθε φορά που ανοίγει η Αποστολή στην άλλη συσκευή. Δεν χρησιμοποιούνται τα I, O, 0 και 1.': 'The code changes every time Send is opened on the other device. The letters I, O and the digits 0, 1 are never used.',
  'Ναι': 'Yes',
  'Όχι': 'No',

  // Backup & safety snapshots (1.2.0)
  'Δημιουργία backup τώρα': 'Create backup now',
  'Δεν έχει γίνει ακόμη backup': 'No backup has been made yet',
  'Αυτόματα αντίγραφα ασφαλείας': 'Automatic safety copies',
  'Πριν από κάθε αντικατάσταση/εισαγωγή κρατιέται snapshot στη συσκευή': 'A snapshot is kept on the device before every replace/import',
  'Προβολή': 'View',
  'Εισαγωγή backup': 'Import backup',
  'Άκυρο': 'Cancel',
  'Αντικατάσταση': 'Replace',
  'Backup πρώτα': 'Backup first',
  'Αναίρεση': 'Undo',
  'Snapshot τώρα': 'Snapshot now',
  'Επαναφορά': 'Restore',
  'Κλείσιμο': 'Close',
  'Πριν από εισαγωγή backup': 'Before backup import',
  'Πριν από εισαγωγή ICS': 'Before ICS import',
  'Πριν από αντικατάσταση μέσω sync': 'Before sync replace',
  'Πριν από συγχωνευση sync': 'Before sync merge',
  'Πριν από ενημέρωση': 'Before update',
  'Χειροκίνητο': 'Manual',
  'Δεν υπάρχουν ακόμη αυτόματα snapshots. Δημιουργούνται μόλις κάνεις εισαγωγή ή αντικατάσταση.': 'No automatic snapshots yet. They are created as soon as you import or replace data.',
  'Η αποθήκευση ακυρώθηκε — δεν γράφτηκε αρχείο.': 'Saving was cancelled — no file was written.',
  'Άνοιγμα': 'Open',

  // Install permission explainer (1.2.1)
  'Μία άδεια, μία φορά': 'One permission, one time',
  'Όχι τώρα': 'Not now',
  'Συνέχεια στις ρυθμίσεις': 'Continue to settings',
  'Ενεργοποίησε τον διακόπτη και γύρνα πίσω. Μετά πάτα ξανά «Εγκατάσταση τώρα».': 'Turn the switch on and come back. Then press "Install now" again.',

  // Feedback & roadmap (1.2.1)
  'Επικοινωνία & roadmap': 'Contact & roadmap',
  'Τι ετοιμάζει ο dev': "What the dev is working on",
  'Τι δουλεύω τώρα, τι έρχεται σύντομα': 'What I am working on now, what is coming soon',
  'Ανατροφοδοσία': 'Feedback',
  'Πρόβλημα, πρόταση ή ερώτηση': 'A bug, an idea or a question',
  'Αναφορά': 'Report',
  'Δουλεύω τώρα': 'Working on now',
  'Σύντομα': 'Soon',
  'Το σκέφτομαι': 'Considering',
  'Τίποτα προς το παρόν.': 'Nothing for now.',
  'Αυτά είναι σχέδια, όχι υποσχέσεις. Αν κάτι σου φαίνεται σημαντικό, στείλε μου πρόταση από την': 'These are plans, not promises. If something matters to you, send me a suggestion from',
  'Στείλε πρόταση': 'Send a suggestion',
  'Τι θέλεις να αναφέρεις;': 'What would you like to report?',
  'Πρόβλημα': 'Bug',
  'Πρόταση': 'Suggestion',
  'Ερώτηση': 'Question',
  'Κάτι δεν δουλεύει όπως πρέπει': 'Something does not work as it should',
  'Μια ιδέα για βελτίωση': 'An idea for improvement',
  'Δεν κατάλαβα κάτι': 'I did not understand something',
  'Περιγραφή': 'Description',
  'Περιέγραψε τι έγινε, τι περίμενες, και πώς να το αναπαράγω…': 'Describe what happened, what you expected, and how to reproduce it…',
  'Να συμπεριληφθούν τεχνικά στοιχεία': 'Include technical details',
  'Ποτέ': 'Never',
  'τίτλοι, σημειώσεις, τοποθεσίες ή ημερομηνίες.': 'titles, notes, locations or dates.',
  'Προεπισκόπηση': 'Preview',
  'Αποστολή (σύντομα)': 'Send (coming soon)',
  'Ακριβώς αυτό θα στελνόταν': 'This is exactly what would be sent',
  'Αντιγραφή': 'Copy',
  'Αποθήκευση': 'Save',
  'Η αναφορά αντιγράφηκε.': 'The report was copied.',
  'Δεν έγινε αντιγραφή.': 'Could not copy.',
  'Η αποστολή δεν είναι ενεργή ακόμη.': 'Sending is not active yet.',
  'δεν φεύγει τίποτα από τη συσκευή': 'nothing leaves the device',
  'Η αποστολή θα ενεργοποιηθεί με το Dev Hub. Προς το παρόν αποθήκευσε ή αντίγραψε την αναφορά.': 'Sending will be enabled with the Dev Hub. For now, save or copy the report.',
  'Διάλεξε είδος αναφοράς.': 'Choose a report type.',
  'Γράψε λίγα περισσότερα (τουλάχιστον 10 χαρακτήρες) για να είναι χρήσιμο.': 'Write a little more (at least 10 characters) so it is useful.',
  'Η περιγραφή είναι πολύ μεγάλη (όριο 4000 χαρακτήρες).': 'The description is too long (4000 character limit).',
  // QR readability / camera helpers (1.5.1)
  'Μεγάλη προβολή QR': 'Large QR view',
  'QR συγχρονισμού': 'Sync QR',
  'QR σύνδεσης συγχρονισμού': 'Sync link QR',
  'QR πακέτου συγχρονισμού': 'Sync package QR',
  'Αντίστροφα χρώματα': 'Invert colours',
  'Μέγεθος': 'Size',
  'Αν η οθόνη γυαλίζει, χαμήλωσε λίγο τη φωτεινότητα ή γείρε ελαφρά το laptop. Το QR μένει μαύρο/άσπρο για μέγιστη αντίθεση.': 'If the screen glares, lower the brightness a little or tilt the laptop slightly. The QR stays black/white for maximum contrast.',
  'Φακός': 'Torch',
  'Φακός: ανενεργός': 'Torch: off',
  'Φακός: ενεργός': 'Torch: on',
  'Ο φακός δεν υποστηρίζεται εδώ': 'Torch is not supported here',
  // Event editor sections / notes roll (1.5.2)
  'Κατηγορία & χρώμα': 'Category & colour',
  'Τοποθεσία & σημειώσεις': 'Location & notes',
  'Επανάληψη & υπενθύμιση': 'Repeat & reminder',
  'προσαρμοσμένο χρώμα': 'custom colour',
  'Τοποθεσία + σημείωση': 'Location + note',
  'Σημείωση': 'Note',
  'Χωρίς επανάληψη': 'No repeat',
}));

// Dynamic strings: [pattern, builder]. Keep these tight so user text is not rewritten.
const PATTERNS = [
  [/^Θέμα: (Αυτόματο|Φωτεινό|Σκοτεινό)$/, m => `Theme: ${{ 'Αυτόματο': 'Automatic', 'Φωτεινό': 'Light', 'Σκοτεινό': 'Dark' }[m[1]]}`],
  [/^Είσαι ενημερωμένος\/η \((.+)\)\. ✅$/, m => `You are up to date (${m[1]}). ✅`],
  [/^Διαθέσιμη: (.+)$/, m => `Available: ${m[1]}`],
  [/^Offline cache έκδοσης (.+)$/, m => `Offline cache for version ${m[1]}`],
  [/^QR (\d+) από (\d+)$/, m => `QR ${m[1]} of ${m[2]}`],
  [/^Ελήφθησαν (\d+)\/(\d+) QR$/, m => `Received ${m[1]}/${m[2]} QR`],
  [/^(\d+) γεγονότα · (\d+) QR$/, m => `${m[1]} events · ${m[2]} QR`],
  [/^Συγχώνευση: (\d+) νέα, (\d+) ενημερώσεις, (\d+) αμετάβλητα\.$/, m => `Merge: ${m[1]} new, ${m[2]} updated, ${m[3]} unchanged.`],
  [/^Συγχρονίστηκαν (\d+) γεγονότα\.$/, m => `Synced ${m[1]} events.`],
  [/^Εισήχθησαν (\d+) νέα, (\d+) ενημερώσεις\.$/, m => `Imported ${m[1]} new, ${m[2]} updated.`],
  [/^Το αρχείο (.+) δημιουργήθηκε\.$/, m => `File ${m[1]} created.`],
  [/^Λείπουν: (.+)$/, m => `Missing: ${m[1]}`],
  [/^Schema v1 · (\d+) γεγονότα · (.+)$/, m => `Schema v1 · ${m[1]} events · ${m[2]}`],
  [/^(\d+)\/(\d+) έλεγχοι OK$/, m => `${m[1]}/${m[2]} checks OK`],
  [/^\+(\d+) ακόμα$/, m => `+${m[1]} more`],
  [/^έως (.+)$/, m => `until ${m[1]}`],
  [/^από (.+)$/, m => `from ${m[1]}`],
  [/^Ο έλεγχος απέτυχε: (.+)$/, m => `Check failed: ${m[1]}`],
  [/^(\d+) μπλοκ$/, m => `${m[1]} blocks`],
  [/^Εφαρμόστηκαν (\d+) μαθήματα για (\d+) εβδομάδες\.$/, m => `Applied ${m[1]} lessons for ${m[2]} weeks.`],
];

/** Translate a single UI string. Returns the input unchanged for Greek. */
export function t(text) {
  if (current !== 'en' || typeof text !== 'string') return text;
  const trimmed = text.trim();
  if (!trimmed) return text;
  let out = DICT.get(trimmed);
  if (out === undefined) {
    for (const [re, fn] of PATTERNS) { const m = re.exec(trimmed); if (m) { out = fn(m); break; } }
  }
  if (out === undefined) return text;
  return text.replace(trimmed, out);
}

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'CODE', 'PRE']);
const ATTRS = ['placeholder', 'title', 'aria-label'];

function translateElement(el) {
  if (el.nodeType === 1) {
    if (SKIP_TAGS.has(el.tagName) || el.hasAttribute('data-nt')) return;
    for (const a of ATTRS) {
      if (!el.hasAttribute(a)) continue;
      const v = el.getAttribute(a); const tv = t(v);
      if (tv !== v) el.setAttribute(a, tv);
    }
  }
}

/** Translate a subtree in place. Safe to call repeatedly. */
export function applyI18n(root = document.body) {
  if (current !== 'en' || !root) return;
  translateElement(root);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode(node) {
      if (node.nodeType === 1) {
        return (SKIP_TAGS.has(node.tagName) || node.hasAttribute('data-nt'))
          ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      }
      const p = node.parentElement;
      if (!p || SKIP_TAGS.has(p.tagName) || p.closest('[data-nt]')) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  const texts = [];
  let n;
  while ((n = walker.nextNode())) {
    if (n.nodeType === 3) texts.push(n); else translateElement(n);
  }
  for (const node of texts) {
    const v = node.nodeValue; const tv = t(v);
    if (tv !== v) node.nodeValue = tv;
  }
}

let observer = null;
/** Keep newly rendered UI translated (dialogs, toasts, re-renders). */
export function startI18n() {
  if (observer) return;
  observer = new MutationObserver(records => {
    if (current !== 'en') return;
    for (const r of records) {
      if (r.type === 'childList') for (const node of r.addedNodes) applyI18n(node.nodeType === 3 ? node.parentElement : node);
      else if (r.type === 'characterData') {
        const p = r.target.parentElement;
        if (p && !p.closest('[data-nt]')) { const v = r.target.nodeValue; const tv = t(v); if (tv !== v) r.target.nodeValue = tv; }
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
}

/** Switch language. Returns the active language id. */
export function setLanguage(lang) {
  current = lang === 'en' ? 'en' : 'el';
  setLocale(current);
  document.documentElement.lang = current;
  if (current === 'en') { startI18n(); applyI18n(document.body); }
  return current;
}
