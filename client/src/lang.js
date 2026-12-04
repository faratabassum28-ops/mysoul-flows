// All screen words for team members live here. English is the key; add a language by adding another table.
export const LANG = (typeof localStorage !== "undefined" && localStorage.lang) || "en";
export const HI = {
  "My tasks": "मेरे काम", "Alerts": "सूचनाएँ", "My score": "मेरा स्कोर", "Team scores": "टीम स्कोर", "Step board": "स्टेप बोर्ड", "Flows": "फ़्लो", "Team": "टीम", "Settings": "सेटिंग्स", "Language": "भाषा",
  "Signed in as": "इस नाम से लॉग इन:", "Change password": "पासवर्ड बदलें", "Sign out": "लॉग आउट",
  "Nothing to do right now. New tasks show up here.": "अभी कोई काम नहीं है। नए काम यहाँ दिखेंगे।", "Open task": "काम खोलें", "Give to someone else": "किसी और को दें", "Done + fill details": "पूरा करें + जानकारी भरें", "Mark done": "पूरा हुआ",
  "What happens next": "इसके बाद क्या होगा", "When it is due": "कब तक करना है", "Who does it": "कौन करेगा", "Usual person": "सामान्य व्यक्ति", "Note for the next person": "अगले व्यक्ति के लिए नोट", "optional": "वैकल्पिक", "Choose": "चुनें", "Yes": "हाँ", "No": "नहीं",
  "Done. Next task is ready.": "हो गया। अगला काम तैयार है।", "Task moved.": "काम दूसरे व्यक्ति को दे दिया गया।", "Undone.": "वापस किया गया।", "Task done. ": "काम पूरा हुआ। ", "Undo": "वापस करें",
  "Late by {x}": "{x} की देरी", "Due in {x}": "{x} में देय", "{n} min": "{n} मिनट", "{n} hours": "{n} घंटे", "{n} days": "{n} दिन",
  "📌 New task": "📌 नया काम", "⏰ Due soon": "⏰ जल्दी देय", "❌ Late": "❌ देर से", "⚠️ Problem": "⚠️ समस्या", "☀️ Today": "☀️ आज", "No alerts yet. Reminders and late warnings show up here.": "अभी कोई सूचना नहीं है। रिमाइंडर और देरी की चेतावनी यहाँ दिखेंगी।",
  "Yesterday": "कल", "Today so far": "आज अब तक", "Last 7 days": "पिछले 7 दिन", "By flow": "फ़्लो के अनुसार", "Flow": "फ़्लो", "Due": "देय", "On time ✅": "समय पर ✅", "On-time %": "समय पर %", "{a} of {b} on time ✅": "{b} में से {a} समय पर ✅",
  "No tasks have come due yet. Your score shows up here.": "अभी कोई काम देय नहीं हुआ है। आपका स्कोर यहाँ दिखेगा।",
  "Email": "ईमेल", "Password": "पासवर्ड", "Sign in": "लॉग इन करें", "Create company": "कंपनी बनाएँ", "Set up a new company": "नई कंपनी बनाएँ", "I already have an account": "मेरा अकाउंट पहले से है", "Company name": "कंपनी का नाम", "Your name": "आपका नाम",
  "6-digit code": "6 अंकों का कोड", "8 or more characters": "8 या अधिक अक्षर", "We sent a 6-digit code to your WhatsApp. Type it below.": "हमने आपके WhatsApp पर 6 अंकों का कोड भेजा है। नीचे लिखें।",
  "Choose your own password": "अपना पासवर्ड चुनें", "You are using a starting password. Pick a new one to continue.": "आप शुरुआती पासवर्ड इस्तेमाल कर रहे हैं। आगे बढ़ने के लिए नया पासवर्ड चुनें।",
  "Starting password": "शुरुआती पासवर्ड", "New password": "नया पासवर्ड", "Current password": "मौजूदा पासवर्ड", "Save password": "पासवर्ड सेव करें", "Password changed.": "पासवर्ड बदल गया।",
  "Cancel": "रद्द करें", "OK": "ठीक है", "Save": "सेव करें", "Give this task to someone else": "यह काम किसी और को दें", "Who should do it": "कौन करेगा", "Why": "क्यों", "Give task": "काम दें", "On leave today": "आज छुट्टी पर हैं", "Could not do that": "यह नहीं हो पाया",
};
export const tr = (s, v) => { if (s == null) return s; let o = LANG === "hi" && HI[s] ? HI[s] : s; if (v) for (const k in v) o = o.split(`{${k}}`).join(v[k]); return o; }; // {x} marks a value filled in at run time
