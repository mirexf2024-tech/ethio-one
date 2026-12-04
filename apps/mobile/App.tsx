import React, { useEffect, useMemo, useState } from "react";
import * as SecureStore from "expo-secure-store";
import {
  Alert, Image, KeyboardAvoidingView, Linking, Platform, Pressable, SafeAreaView,
  ScrollView, StatusBar, StyleSheet, Text, TextInput, View
} from "react-native";
import {
  ArrowRight, ArrowLeft, Globe2, ShieldCheck, Sparkles, UserRound,
  LockKeyhole, Mail, Phone, Check, ChevronDown, Eye, EyeOff, Users, PlayCircle, Radio,
  MessageCircle, ShoppingBag, Newspaper, GraduationCap, Cpu, WalletCards, Coffee,
  Plane, BriefcaseBusiness, Clapperboard, BookOpen, Coins, Shield, Headphones
} from "lucide-react-native";

type Language = "OM" | "AM" | "EN";
type Screen = "welcome" | "register" | "signin" | "verify" | "forgot" | "reset" | "account";
const LOGO_URI = "https://raw.githubusercontent.com/mirexf2024-tech/ethio-one/main/ETHIO%20ONE%20logo%20identity.png";
const API = "https://ethio-one-api.onrender.com/api/v1/auth";
const API_ROOT = "https://ethio-one-api.onrender.com/api/v1";
const C = { navy:"#082B59", navy2:"#061E3D", gold:"#D9A928", ink:"#152238", muted:"#748197", line:"#E7EBF1", bg:"#F5F7FA", white:"#FFFFFF", pale:"#F0F4FA" };

const services = [
  {name:"Ethio Meet", icon:Headphones, color:"#D9A928", bg:"#FFF7DF", available:true},
  {name:"Ethio Social", icon:Users, color:"#2878D0", bg:"#EAF3FF", available:true},
  {name:"Ethio Chat", icon:MessageCircle, color:"#16A085", bg:"#E9F9F4", available:true},
  {name:"Ethio Live", icon:Radio, color:"#D94B78", bg:"#FFF0F6", available:true},
  {name:"Ethio Tube", icon:PlayCircle, color:"#E34F58", bg:"#FFF0F1", available:false},
  {name:"Ethio Market", icon:ShoppingBag, color:"#D58A16", bg:"#FFF6E8", available:false},
  {name:"Ethio News", icon:Newspaper, color:"#3974A8", bg:"#EDF5FB", available:false},
  {name:"Ethio Learning", icon:GraduationCap, color:"#7654C8", bg:"#F2EEFF", available:false},
  {name:"Ethio Technology", icon:Cpu, color:"#287F91", bg:"#E9F7FA", available:false},
  {name:"PAYO", icon:WalletCards, color:"#18865B", bg:"#EAF8F0", available:false},
  {name:"DEBO", icon:Users, color:"#9A7920", bg:"#FBF7E8", available:false},
  {name:"Ethio Wallet", icon:WalletCards, color:"#18865B", bg:"#EAF8F0", available:false},
  {name:"Ethio Travel", icon:Plane, color:"#3483C7", bg:"#EDF5FF", available:false},
  {name:"Ethio Assistant", icon:Sparkles, color:"#9A69CE", bg:"#F6F0FF", available:false},
  {name:"Ethio Service", icon:Headphones, color:"#18865B", bg:"#EAF8F0", available:false},
  {name:"Ethio Jobs", icon:BriefcaseBusiness, color:"#A66A2B", bg:"#FBF2E9", available:false},
  {name:"Ethio Access", icon:Shield, color:"#3866A8", bg:"#EEF3FC", available:false},
  {name:"Ethio Studio", icon:Clapperboard, color:"#B24E9B", bg:"#FCEFFA", available:false},
  {name:"Ethio Religio", icon:BookOpen, color:"#9C7920", bg:"#FBF7E8", available:false},
  {name:"Ethio Earn", icon:Coins, color:"#1C966B", bg:"#E9F8F1", available:false},
  {name:"Ethio Email", icon:Mail, color:"#2878D0", bg:"#EAF3FF", available:false},
  {name:"Ethio Sport", icon:Radio, color:"#23834A", bg:"#EAF8EF", available:false},
  {name:"Ethio Lottery", icon:Coins, color:"#B7791F", bg:"#FFF7E6", available:false},
  {name:"Ethio Cafe", icon:Coffee, color:"#A66A2B", bg:"#FBF2E9", available:false}
];

const copy = {
  OM: {
    tagline:"Waan hunda bakka tokkotti.", intro:"Eenummaa dijitaalaa kee tokkoon tajaajiloota hedduu fayyadami.",
    create:"Ethio ID Uumi", signin:"Seeni", already:"Herrega qabdaa?", start:"Jalqabi", full:"Maqaa guutuu", phone:"Lakkoofsa bilbilaa", identity:"Ethio ID, imeelii ykn bilbila", email:"Imeelii", password:"Jecha icciitii", country:"Biyya", countryValue:"Itoophiyaa", region:"Naannoo", city:"Magaalaa", username:"Maqaa fayyadamaa", terms:"Haala itti fayyadamaa fi imaammata iccitii nan fudhadha.", continue:"Itti fufi", back:"Duubatti", secure:"Eenummaa kee nageenyaan eegi", subtitle:"Ethio ID kee uumi; tajaajiloota afur amma banaa fi 20 gara fuulduraa.", loginTitle:"Baga nagaan deebite", loginSub:"Ethio ID kee fayyadamuun seeni.", preview:"", verifyTitle:"OTP mirkaneessi", verifyHint:"Koodiin imeelii keetti ergame galchi.", code:"Koodii OTP", forgot:"Jecha icciitii irraanfatte?", newPassword:"Jecha icciitii haaraa", resend:"Koodii irra deebi’ii ergi", sent:"Koodiin mirkaneessaa ergameera.", logout:"Ba’i", accountReady:"Baga nagaan dhuftan", chooseChannel:"Koodiin eessa haa ergamu?", emailOnly:"Koodiin mirkaneessaa gara imeelii kee ergame galchi.", emailChannel:"Imeelii", smsChannel:"SMS", serviceHeading:"Tajaajiloota afur amma banaa", serviceCaption:"Tajaajiloota 20 biroo · Dhufaa jiru", language:"Afaan", show:"Mul'isi", hide:"Dhoksii", serviceAvailable:"Banaa", serviceComingSoon:"Dhufaa jira", required:"Maaloo odeeffannoo dirqamaa guuti.", contactRequired:"Imeelii ykn lakkoofsa bilbilaa karaa filatte galchi.", emailInvalid:"Imeeliin sirrii miti.", phoneInvalid:"Lakkoofsi bilbilaa sirrii miti.", passwordShort:"Jecha icciitii yoo xiqqaate qubee 8 qabaachuu qaba.", termsRequired:"Itti fufuuf waliigaltee fudhadhu.", telegramTitle:"Telegram account", telegramDesc:"Ethio One account kee Telegram waliin nageenyaan walitti hidhi. Link nageenya qabu app kana irraa qofa bani.", telegramButton:"Telegram wal qunnamsiisi", telegramUnavailable:"Ammaaf walitti hidhuun hin danda’amu. Mirkaneessi account yeroo banamu deebi’ii yaali.", profileId:"Ethio ID",profileEmail:"Imeelii",profilePhone:"Bilbila",profileLocation:"Bakka jireenyaa",rolesLabel:"Gahee account",notificationsLabel:"Beeksisa",noNotifications:"Beeksisni amma hin jiru.",profileRefresh:"Odeeffannoo haaromsi",planTitle:"Karoora account",freePlan:"Free",premiumPlan:"Premium",planUnknown:"Hin argamne",availableServices:"Tajaajiloota banaa",lockedServices:"Tajaajiloota cufaman",entitlementsUnavailable:"Odeeffannoon tajaajilaa amma hin argamne.",coreFree:"Tajaajiloonni bu’uuraa bilisa turu.",identityStatus:"Haala mirkaneessa eenyummaa",statusUnverified:"Hin mirkanaa’in",statusPending:"Mirkaneessaaf eegaa jira",statusVerified:"Mirkanaa’e",statusMoreInfo:"Odeeffannoo dabalataa barbaachisa",statusRejected:"Hin mirkanoofne",identityRequest:"Mirkaneessa eenyummaa gaafadhu",identityRequestHelp:"Gaaffiin kee admin biratti sakatta’aaf ni ergama.",identityRequestSuccess:"Gaaffiin mirkaneessa eenyummaa ergameera.",identityRequestError:"Gaaffii erguun hin milkoofne. Irra deebi’ii yaali.",contactVerification:"Mirkaneessa odeeffannoo qunnamtii",verified:"Mirkanaa'e",notVerified:"Hin mirkanoofne",verifyContact:"Mirkaneessi",sendCode:"Koodii ergi",confirmCode:"Koodii mirkaneessi",contactCodeHint:"Koodii lakkoofsa 6 qabu galchi.",contactCodeSent:"Koodiin gara",contactVerified:"Odeeffannoon qunnamtii mirkanaa'eera.",contactVerifyError:"Mirkaneessuun hin milkoofne. Irra deebi'ii yaali.",signInAgain:"Maaloo irra deebi’ii seeni."
  },
  AM: {
    tagline:"ሁሉም ነገር በአንድ ቦታ።", intro:"በአንድ ዲጂታል መለያ ብዙ አገልግሎቶችን ይጠቀሙ።",
    create:"Ethio ID ፍጠር", signin:"ግባ", already:"መለያ አለዎት?", start:"ጀምር", full:"ሙሉ ስም", phone:"ስልክ ቁጥር", identity:"Ethio ID፣ ኢሜይል ወይም ስልክ", email:"ኢሜይል", password:"የይለፍ ቃል", country:"አገር", countryValue:"ኢትዮጵያ", region:"ክልል", city:"ከተማ", username:"የተጠቃሚ ስም", terms:"የአጠቃቀም ውሎችን እና የግላዊነት ፖሊሲን እቀበላለሁ።", continue:"ቀጥል", back:"ተመለስ", secure:"መለያዎን በደህና ይጠብቁ", subtitle:"Ethio ID ይፍጠሩ፤ ለ4 አሁን ላሉ እና ለ20 ወደፊት አገልግሎቶች አንድ መለያ።", loginTitle:"እንኳን ደህና መጡ", loginSub:"በEthio ID ይግቡ።", preview:"", verifyTitle:"OTP ያረጋግጡ", verifyHint:"ወደ ኢሜይልዎ የተላከውን ኮድ ያስገቡ።", code:"የOTP ኮድ", forgot:"የይለፍ ቃል ረሱ?", newPassword:"አዲስ የይለፍ ቃል", resend:"ኮዱን እንደገና ላክ", sent:"የማረጋገጫ ኮድ ተልኳል።", logout:"ውጣ", accountReady:"እንኳን ደህና መጡ", chooseChannel:"ኮዱ የት ይላክ?", emailOnly:"የማረጋገጫ ኮድ ወደ ኢሜይልዎ ይላካል።", emailChannel:"ኢሜይል", smsChannel:"SMS", serviceHeading:"4 አሁን የሚገኙ አገልግሎቶች", serviceCaption:"20 ተጨማሪ አገልግሎቶች · በቅርቡ", language:"ቋንቋ", show:"አሳይ", hide:"ደብቅ", serviceAvailable:"አሁን የሚገኝ", serviceComingSoon:"በቅርቡ", required:"እባክዎ አስፈላጊ መረጃዎችን ይሙሉ።", contactRequired:"እባክዎ በመረጡት መንገድ ኢሜይል ወይም ስልክ ቁጥር ያስገቡ።", emailInvalid:"ትክክለኛ ኢሜይል አይደለም።", phoneInvalid:"ትክክለኛ ስልክ ቁጥር አይደለም።", passwordShort:"የይለፍ ቃሉ ቢያንስ 8 ቁምፊዎች መሆን አለበት።", termsRequired:"ለመቀጠል ውሎቹን ይቀበሉ።", telegramTitle:"የTelegram መለያ", telegramDesc:"የEthio One መለያዎን ከTelegram ጋር በደህና ያገናኙ። ደህንነቱ የተጠበቀውን ሊንክ ከዚህ መተግበሪያ ብቻ ይክፈቱ።", telegramButton:"Telegram አገናኝ", telegramUnavailable:"አሁን ማገናኘት አይቻልም። የመለያ ማረጋገጫ ሲነቃ እንደገና ይሞክሩ።", profileId:"Ethio ID",profileEmail:"ኢሜይል",profilePhone:"ስልክ",profileLocation:"አድራሻ",rolesLabel:"የመለያ ሚና",notificationsLabel:"ማሳወቂያዎች",noNotifications:"አሁን ማሳወቂያ የለም።",profileRefresh:"መረጃ አድስ",planTitle:"የመለያ እቅድ",freePlan:"Free",premiumPlan:"Premium",planUnknown:"አይገኝም",availableServices:"የተከፈቱ አገልግሎቶች",lockedServices:"የተቆለፉ አገልግሎቶች",entitlementsUnavailable:"የአገልግሎት መረጃ አሁን አይገኝም።",coreFree:"መሠረታዊ አገልግሎቶች ነፃ ናቸው።",identityStatus:"የማንነት ማረጋገጫ ሁኔታ",statusUnverified:"አልተረጋገጠም",statusPending:"ማረጋገጫ በመጠባበቅ ላይ",statusVerified:"ተረጋግጧል",statusMoreInfo:"ተጨማሪ መረጃ ያስፈልጋል",statusRejected:"አልተቀበለም",identityRequest:"የማንነት ማረጋገጫ ጠይቅ",identityRequestHelp:"ጥያቄዎ ለአስተዳዳሪ ግምገማ ይላካል።",identityRequestSuccess:"የማንነት ማረጋገጫ ጥያቄ ተልኳል።",identityRequestError:"ጥያቄውን መላክ አልተቻለም። እንደገና ይሞክሩ።",contactVerification:"የአድራሻ መረጃ ማረጋገጫ",verified:"ተረጋግጧል",notVerified:"አልተረጋገጠም",verifyContact:"አረጋግጥ",sendCode:"ኮድ ላክ",confirmCode:"ኮድ አረጋግጥ",contactCodeHint:"6 አሃዝ ያለውን ኮድ ያስገቡ።",contactCodeSent:"ኮዱ ወደ",contactVerified:"የአድራሻ መረጃው ተረጋግጧል።",contactVerifyError:"ማረጋገጥ አልተቻለም። እንደገና ይሞክሩ።",signInAgain:"እባክዎ እንደገና ይግቡ።"
  },
  EN: {
    tagline:"Everything. In one place.", intro:"One digital identity. A world of Ethiopian services.",
    create:"Create Ethio ID", signin:"Sign in", already:"Already have an account?", start:"Get started", full:"Full name", phone:"Phone number", identity:"Ethio ID, email or phone", email:"Email address", password:"Password", country:"Country", countryValue:"Ethiopia", region:"Region", city:"City", username:"Username", terms:"I agree to the Terms of Service and Privacy Policy.", continue:"Continue", back:"Back", secure:"Your identity, protected", subtitle:"Create your Ethio ID — four selected services now, with 20 more coming soon.", loginTitle:"Welcome back", loginSub:"Sign in with your Ethio ID.", preview:"", verifyTitle:"Verify your OTP", verifyHint:"Enter the code sent to your email.", code:"OTP code", forgot:"Forgot password?", newPassword:"New password", resend:"Resend code", sent:"A verification code has been sent.", logout:"Sign out", accountReady:"Welcome", chooseChannel:"Where should we send your code?", emailOnly:"Your verification code will be sent to your email address.", emailChannel:"Email", smsChannel:"SMS", serviceHeading:"Four selected services", serviceCaption:"20 more services · Coming soon", language:"Language", show:"Show", hide:"Hide", serviceAvailable:"Available", serviceComingSoon:"Coming soon", required:"Please complete all required fields.", contactRequired:"Enter the email address or phone number for your selected method.", emailInvalid:"Enter a valid email address.", phoneInvalid:"Enter a valid phone number.", passwordShort:"Password must be at least 8 characters.", termsRequired:"Accept the terms to continue.", telegramTitle:"Telegram account", telegramDesc:"Securely link your Ethio One account to Telegram. Only open the secure link generated inside this app.", telegramButton:"Link Telegram account", telegramUnavailable:"Account linking is not available yet. Please try again when account verification is enabled.", profileId:"Ethio ID",profileEmail:"Email",profilePhone:"Phone",profileLocation:"Location",rolesLabel:"Account roles",notificationsLabel:"Notifications",noNotifications:"No notifications yet.",profileRefresh:"Refresh account",planTitle:"Account plan",freePlan:"Free",premiumPlan:"Premium",planUnknown:"Unavailable",availableServices:"Available services",lockedServices:"Locked services",entitlementsUnavailable:"Service access information is unavailable right now.",coreFree:"Core services remain free.",identityStatus:"Identity verification status",statusUnverified:"Not verified",statusPending:"Pending review",statusVerified:"Verified",statusMoreInfo:"More information needed",statusRejected:"Not approved",identityRequest:"Request identity verification",identityRequestHelp:"Your request will be sent to the admin team for review.",identityRequestSuccess:"Your identity verification request has been submitted.",identityRequestError:"Could not submit your request. Please try again.",contactVerification:"Contact verification",verified:"Verified",notVerified:"Not verified",verifyContact:"Verify",sendCode:"Send code",confirmCode:"Confirm code",contactCodeHint:"Enter the 6-digit code.",contactCodeSent:"Code sent to",contactVerified:"Contact method verified.",contactVerifyError:"Verification failed. Please try again.",signInAgain:"Please sign in again."
  }
};

function Field({label, icon:Icon, value, onChangeText, placeholder, secureTextEntry=false, keyboardType="default", autoCapitalize="none", trailing}: any) {
  return <View style={s.field}><Text style={s.label}>{label}</Text><View style={s.inputWrap}><Icon size={18} color={C.gold}/><TextInput value={value} onChangeText={onChangeText} accessibilityLabel={label} placeholder={placeholder || label} placeholderTextColor="#A0AABA" secureTextEntry={secureTextEntry} keyboardType={keyboardType} autoCapitalize={autoCapitalize} autoCorrect={false} style={s.input}/>{trailing}</View></View>;
}
function PrimaryButton({title,onPress}: {title:string;onPress:()=>void}) {
  return <Pressable onPress={onPress} style={({pressed})=>[s.primary,pressed&&{opacity:.86}]}><Text style={s.primaryText}>{title}</Text><ArrowRight size={19} color={C.navy2}/></Pressable>;
}

export default function App() {
  const [language,setLanguage] = useState<Language>("OM");
  const [screen,setScreen] = useState<Screen>("welcome");
  const [showPassword,setShowPassword] = useState(false);
  const [accepted,setAccepted] = useState(false);
  const [channel,setChannel] = useState<"email"|"sms">("email");
  const [userId,setUserId] = useState(""); const [otp,setOtp] = useState("");
  const [resetPassword,setResetPassword] = useState(""); const [resetDestination,setResetDestination] = useState("");
  const [busy,setBusy] = useState(false); const [accountName,setAccountName] = useState(""); const [notice,setNotice] = useState("");
  const [contactChallengeChannel,setContactChallengeChannel] = useState<"email"|"sms"|null>(null); const [contactCode,setContactCode] = useState(""); const [contactDestination,setContactDestination] = useState("");
  const [accountProfile,setAccountProfile] = useState<any>(null); const [accountRoles,setAccountRoles] = useState<any[]>([]); const [accountNotifications,setAccountNotifications] = useState<any[]>([]); const [entitlements,setEntitlements] = useState<any>(null);
  const [form,setForm] = useState({full:"",phone:"",email:"",password:"",username:"",country:"",region:"",city:""});
  const t = copy[language];
  const set = (key:keyof typeof form, value:string) => setForm(old=>({...old,[key]:value}));
  const langLabel = useMemo(()=>({OM:"Oromoo",AM:"አማርኛ",EN:"English"}[language]),[language]);

  const request=async(path:string,body:any)=>{const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),60000);let r:Response;try{r=await fetch(API+path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),signal:controller.signal});}catch(e:any){const message=language==="OM"?"Intarneetiin addaan citeera ykn serveriin deebii hin kennine. Irra deebi'ii yaali.":language==="AM"?"የኢንተርኔት ግንኙነት ተቋርጧል። እንደገና ይሞክሩ።":"Connection failed or timed out. Please check your internet and try again.";throw new Error(message);}finally{clearTimeout(timer);}const d=await r.json().catch(()=>({error:"Could not read server response."}));if(!r.ok){const error:any=new Error(d.error||"Request failed.");error.payload=d;throw error;}return d;};
  const loadAccount=async()=>{
    const token=await SecureStore.getItemAsync("ethio_one_access");
    if(!token)return;
    const headers={Authorization:"Bearer "+token,"Content-Type":"application/json"};
    const [profileResult,notificationsResult,entitlementsResult]=await Promise.allSettled([
      fetch(API_ROOT+"/account/profile",{headers,cache:"no-store"}),
      fetch(API_ROOT+"/account/notifications?limit=10",{headers,cache:"no-store"}),
      fetch(API_ROOT+"/account/entitlements",{headers,cache:"no-store"})
    ]);
    if(profileResult.status==="fulfilled"&&profileResult.value.ok){
      const data=await profileResult.value.json();
      setAccountProfile(data);setAccountRoles(Array.isArray(data.roles)?data.roles:[]);
      setAccountName(data.user?.fullName||data.user?.username||"Ethio One");
      const savedLocale=data.user?.profile?.locale;
      if(savedLocale==="om"||savedLocale==="am"||savedLocale==="en")setLanguage(savedLocale.toUpperCase() as Language);
    }
    if(notificationsResult.status==="fulfilled"&&notificationsResult.value.ok){
      const data=await notificationsResult.value.json();
      setAccountNotifications(Array.isArray(data.notifications)?data.notifications:[]);
    }
    if(entitlementsResult.status==="fulfilled"&&entitlementsResult.value.ok){
      const data=await entitlementsResult.value.json();
      setEntitlements(data&&typeof data.planKey==="string"&&Array.isArray(data.modules)?data:null);
    } else { setEntitlements(null); }
  };
  const saveSession=async(d:any)=>{
    await SecureStore.setItemAsync("ethio_one_access",d.accessToken);
    await SecureStore.setItemAsync("ethio_one_refresh",d.refreshToken);
    setAccountName(d.user?.fullName||d.user?.username||"Ethio One");
    setScreen("account");
    await loadAccount().catch(()=>{});
  };
  const submitAction=async()=>{if(busy)return;try{setBusy(true);setNotice("");
    if(screen==="register"){
      if(!form.full.trim()||!form.username.trim()||!form.password)throw new Error(t.required);
      if(channel==="email"&&!form.email.trim())throw new Error(t.contactRequired);
      if(channel==="sms"&&!form.phone.trim())throw new Error(t.contactRequired);
      if(!form.email.trim()&&!form.phone.trim())throw new Error(t.contactRequired);
      if(form.email.trim()&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()))throw new Error(t.emailInvalid);
      if(form.phone.trim()&&!/^\+?[0-9\s()-]{7,20}$/.test(form.phone.trim()))throw new Error(t.phoneInvalid);
      if(form.password.length<8)throw new Error(t.passwordShort);if(!accepted)throw new Error(t.termsRequired);
      const selected=channel;
      const d=await request("/register",{fullName:form.full.trim(),username:form.username.trim(),email:form.email.trim()||undefined,phone:form.phone.trim()||undefined,country:form.country.trim()||"Ethiopia",locale:language.toLowerCase(),password:form.password,termsAccepted:true,channel:selected});
      set("password","");setUserId(d.userId);setChannel(selected);setOtp("");setNotice(t.sent);setScreen("verify");
    }else if(screen==="signin"){
      if(!form.phone.trim()||!form.password)throw new Error(t.required);
      await saveSession(await request("/login",{identity:form.phone.trim(),password:form.password}));set("password","");
    }else if(screen==="verify"){
      if(!/^\d{6}$/.test(otp))throw new Error(t.code+" — 6 digits");
      await saveSession(await request("/verify",{userId,channel,code:otp}));
    }else if(screen==="forgot"){
      const ch=channel;const dest=ch==="email"?form.email.trim():form.phone.trim();if(!dest)throw new Error(t.contactRequired);if(ch==="email"&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dest))throw new Error(t.emailInvalid);if(ch==="sms"&&!/^\+?[0-9\s()-]{7,20}$/.test(dest))throw new Error(t.phoneInvalid);
      await request("/password/forgot",{destination:dest,channel:ch});setResetDestination(dest);setChannel(ch);setOtp("");setNotice(t.sent);setScreen("reset");
    }else if(screen==="reset"){
      if(!/^\d{6}$/.test(otp))throw new Error(t.code+" — 6 digits");if(resetPassword.length<8)throw new Error(t.passwordShort);
      await request("/password/reset",{destination:resetDestination,channel,code:otp,newPassword:resetPassword});
      Alert.alert("Ethio One",language==="OM"?"Jecha icciitii haaromfameera. Amma seeni.":"Password updated. Please sign in.");setScreen("signin");setOtp("");setResetPassword("");
    }
  }catch(e:any){if(screen==="register"&&e?.payload?.userId){set("password","");setUserId(e.payload.userId);setChannel(e.payload.channel||channel);setOtp("");setNotice(e.message+" You can request a new code below.");setScreen("verify");}else{Alert.alert("Ethio One",e?.message||"Something went wrong.");}}finally{setBusy(false);}};
  const changeLanguage=async(next:Language)=>{setLanguage(next);const token=await SecureStore.getItemAsync("ethio_one_access");if(!token)return;try{await fetch(API_ROOT+"/account/profile",{method:"PATCH",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({locale:next.toLowerCase()})});}catch{}};
  const startContactVerification=async(ch:"email"|"sms")=>{if(busy)return;try{setBusy(true);const token=await SecureStore.getItemAsync("ethio_one_access");if(!token)throw new Error(t.signInAgain);const response=await fetch(API_ROOT+"/auth/contacts/verification/start",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({channel:ch})});const data=await response.json().catch(()=>({}));if(!response.ok){if(response.status===401)throw new Error(t.signInAgain);throw new Error(data.error||t.contactVerifyError);}setContactChallengeChannel(ch);setContactCode("");setContactDestination(data.destination||"");Alert.alert("Ethio One",t.contactCodeSent+" "+(data.destination||""));}catch(e:any){Alert.alert("Ethio One",e?.message||t.contactVerifyError);}finally{setBusy(false);}};
  const confirmContactVerification=async()=>{if(busy||!contactChallengeChannel)return;if(!/^\d{6}$/.test(contactCode)){Alert.alert("Ethio One",t.contactCodeHint);return;}try{setBusy(true);const token=await SecureStore.getItemAsync("ethio_one_access");if(!token)throw new Error(t.signInAgain);const response=await fetch(API_ROOT+"/auth/contacts/verification/confirm",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({channel:contactChallengeChannel,code:contactCode})});const data=await response.json().catch(()=>({}));if(!response.ok){if(response.status===401)throw new Error(t.signInAgain);throw new Error(data.error||t.contactVerifyError);}setContactChallengeChannel(null);setContactCode("");setContactDestination("");await loadAccount();Alert.alert("Ethio One",t.contactVerified);}catch(e:any){Alert.alert("Ethio One",e?.message||t.contactVerifyError);}finally{setBusy(false);}};
  const requestIdentityVerification=async()=>{if(busy)return;try{setBusy(true);const token=await SecureStore.getItemAsync("ethio_one_access");if(!token)throw new Error(t.signInAgain);const response=await fetch(API_ROOT+"/account/identity-verification/request",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({})});if(!response.ok){if(response.status===401)throw new Error(t.signInAgain);throw new Error(t.identityRequestError);}await loadAccount();Alert.alert("Ethio One",t.identityRequestSuccess);}catch(e:any){Alert.alert("Ethio One",e?.message||t.identityRequestError);}finally{setBusy(false);}};
  const startTelegramLink=async()=>{if(busy)return;try{setBusy(true);const token=await SecureStore.getItemAsync("ethio_one_access");if(!token)throw new Error(t.signInAgain);const response=await fetch("https://ethio-one-api.onrender.com/api/v1/telegram/link/start",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"}});const data=await response.json().catch(()=>({}));if(!response.ok){if(response.status===503)throw new Error(t.telegramUnavailable);if(response.status===401)throw new Error(t.signInAgain);throw new Error(t.telegramUnavailable);}if(typeof data.link!=="string"||!/^https:\/\/t\.me\/EthioOneSupportBot\?start=[A-Za-z0-9_-]{32,128}$/.test(data.link))throw new Error(t.telegramUnavailable);await Linking.openURL(data.link);}catch(e:any){Alert.alert("Ethio One",e?.message||t.telegramUnavailable);}finally{setBusy(false);}};
  const resendCode=async()=>{if(busy)return;try{setBusy(true);await request("/verification/resend",{userId,channel});setNotice(t.sent);}catch(e:any){Alert.alert("Ethio One",e?.message||"Could not resend code.");}finally{setBusy(false);}};
  const signOut=async()=>{try{const token=await SecureStore.getItemAsync("ethio_one_refresh");if(token)await request("/logout",{refreshToken:token}).catch(()=>{});await SecureStore.deleteItemAsync("ethio_one_access");await SecureStore.deleteItemAsync("ethio_one_refresh");}finally{setAccountName("");setAccountProfile(null);setAccountRoles([]);setAccountNotifications([]);setEntitlements(null);set("password","");setResetPassword("");setOtp("");setScreen("welcome");}};
  useEffect(()=>{let active=true;(async()=>{try{const token=await SecureStore.getItemAsync("ethio_one_access");if(!token||!active)return;const r=await fetch(API+"/me",{headers:{Authorization:"Bearer "+token}});if(r.ok){const d=await r.json();if(active){setAccountName(d.user?.fullName||d.user?.username||"Ethio One");setScreen("account");await loadAccount().catch(()=>{});}return;}const refresh=await SecureStore.getItemAsync("ethio_one_refresh");if(refresh){const rr=await fetch(API+"/refresh",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({refreshToken:refresh})});const d=await rr.json();if(rr.ok&&active){await SecureStore.setItemAsync("ethio_one_access",d.accessToken);await SecureStore.setItemAsync("ethio_one_refresh",d.refreshToken);setAccountName("Ethio One");setScreen("account");await loadAccount().catch(()=>{});}else{await SecureStore.deleteItemAsync("ethio_one_access");await SecureStore.deleteItemAsync("ethio_one_refresh");}}}catch{}})();return()=>{active=false;};},[]);
  return <SafeAreaView style={s.safe}>
    <StatusBar barStyle="light-content"/>
    <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==="ios"?"padding":undefined}>
      <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
        <View style={s.topbar}>
          <View style={s.brand}><View style={s.brandMark}><Image source={{uri:LOGO_URI}} style={s.brandMarkImage} resizeMode="contain"/></View><Text style={s.brandName}>ETHIO <Text style={{color:C.gold}}>ONE</Text></Text></View>
          <Pressable style={s.language} onPress={()=>changeLanguage(language==="OM"?"AM":language==="AM"?"EN":"OM")} accessibilityRole="button" accessibilityLabel={t.language}><Globe2 size={15} color={C.navy}/><Text style={s.languageText}>{language}</Text><ChevronDown size={13} color={C.navy}/></Pressable>
        </View>

        {screen==="welcome" ? <>
          <View style={s.hero}>
            <View style={s.orbitOne}/><View style={s.orbitTwo}/>
            <View style={s.heroLogoOuter}><View style={s.heroLogoRing}><Image source={{uri:LOGO_URI}} style={s.heroLogoImage} resizeMode="contain"/></View></View>
            <Text style={s.eyebrow}>ONE ID · MANY SERVICES</Text>
            <Text style={s.heroTitle}>ETHIO{"\n"}<Text style={{color:C.gold}}>ONE</Text></Text>
            <Text style={s.tagline}>{t.tagline}</Text>
            <Text style={s.intro}>{t.intro}</Text>
            <View style={s.serviceHeading}><Text style={s.serviceTitle}>{t.serviceHeading}</Text><Text style={s.serviceCaption}>{t.serviceCaption}</Text></View>
            <View style={s.serviceGrid}>{services.map(item=>{const Icon=item.icon;return <View key={item.name} style={s.serviceCard}><View style={[s.serviceIcon,{backgroundColor:item.bg}]}><Icon size={19} color={item.color} strokeWidth={2.25}/></View><Text style={s.serviceName}>{item.name}</Text><Text style={[s.serviceStatus,item.available?s.serviceStatusActive:null]}>{item.available?t.serviceAvailable:t.serviceComingSoon}</Text></View>;})}</View>
          </View>
          <View style={s.welcomeActions}>
            <PrimaryButton title={t.create} onPress={()=>setScreen("register")}/>
            <Pressable style={s.secondary} onPress={()=>setScreen("signin")}><Text style={s.secondaryText}>{t.signin}</Text></Pressable>
            <Text style={s.bottomPrompt}>{t.already} <Text style={s.inlineLink} onPress={()=>setScreen("signin")}>{t.signin}</Text></Text>
          </View>
          <View style={s.trust}><ShieldCheck size={17} color={C.gold}/><Text style={s.trustText}>{t.secure}</Text></View>
        </> : <>
          <Pressable style={s.back} onPress={()=>setScreen(screen==="verify"?"register":(screen==="reset"||screen==="forgot")?"signin":"welcome")}><ArrowLeft size={18} color={C.navy}/><Text style={s.backText}>{t.back}</Text></Pressable>
          <View style={s.formHeading}><View style={s.formBadge}><UserRound size={22} color={C.gold}/></View><Text style={s.formTitle}>{screen==="register"?t.create:screen==="verify"?t.verifyTitle:screen==="reset"?t.newPassword:screen==="forgot"?t.forgot:screen==="account"?t.accountReady:t.loginTitle}</Text><Text style={s.formSub}>{screen==="register"?t.subtitle:screen==="verify"?t.verifyHint:screen==="reset"?"":screen==="forgot"?t.forgot:screen==="account"?"":t.loginSub}</Text></View>
          {screen==="register" ? <>
            <Field label={t.full} icon={UserRound} value={form.full} onChangeText={(v:string)=>set("full",v)} autoCapitalize="words"/>
            
            <Field label={t.email} icon={Mail} value={form.email} onChangeText={(v:string)=>set("email",v)} keyboardType="email-address" autoCapitalize="none"/>
            <Field label={t.phone} icon={Phone} value={form.phone} onChangeText={(v:string)=>set("phone",v)} keyboardType="phone-pad"/>
            <Field label={t.username} icon={UserRound} value={form.username} onChangeText={(v:string)=>set("username",v)}/>
            <Text style={{fontSize:12,color:C.muted,lineHeight:18}}>Email ykn bilbila tokko galchi; lamaan isaanii galchuunis ni danda'ama.</Text>
            <Text style={s.label}>{t.chooseChannel}</Text>
            <View style={{flexDirection:"row",gap:10}}>
              <Pressable onPress={()=>setChannel("email")} style={[s.secondary,{flex:1,backgroundColor:channel==="email"?C.gold:C.white}]}><Text style={[s.secondaryText,{color:channel==="email"?C.navy:C.ink}]}>{t.emailChannel}</Text></Pressable>
              <Pressable onPress={()=>setChannel("sms")} style={[s.secondary,{flex:1,backgroundColor:channel==="sms"?C.gold:C.white}]}><Text style={[s.secondaryText,{color:channel==="sms"?C.navy:C.ink}]}>{t.smsChannel}</Text></Pressable>
            </View>
            <Field label={t.password} icon={LockKeyhole} value={form.password} onChangeText={(v:string)=>set("password",v)} secureTextEntry={!showPassword} trailing={<Pressable onPress={()=>setShowPassword(v=>!v)} accessibilityRole="button" accessibilityLabel={showPassword?t.hide:t.show} hitSlop={10}><View style={s.passwordToggle}>{showPassword?<EyeOff size={17} color={C.gold}/>:<Eye size={17} color={C.gold}/>}<Text style={s.passwordToggleText}>{showPassword?t.hide:t.show}</Text></View></Pressable>}/>
            <Pressable style={s.termsRow} onPress={()=>setAccepted(v=>!v)} accessibilityRole="checkbox" accessibilityState={{checked:accepted}}><View style={[s.checkbox,accepted&&s.checkboxOn]}>{accepted&&<Check size={13} color={C.white}/>}</View><Text style={s.termsText}>{t.terms}</Text></Pressable>
          </> : screen==="signin" ? <>
            <Field label={t.identity} icon={UserRound} value={form.phone} onChangeText={(v:string)=>set("phone",v)} keyboardType="email-address"/>
            <Field label={t.password} icon={LockKeyhole} value={form.password} onChangeText={(v:string)=>set("password",v)} secureTextEntry={!showPassword} trailing={<Pressable onPress={()=>setShowPassword(v=>!v)} accessibilityRole="button" accessibilityLabel={showPassword?t.hide:t.show} hitSlop={10}><View style={s.passwordToggle}>{showPassword?<EyeOff size={17} color={C.gold}/>:<Eye size={17} color={C.gold}/>}<Text style={s.passwordToggleText}>{showPassword?t.hide:t.show}</Text></View></Pressable>}/>
          </> : screen==="verify" ? <>
            <Text style={s.formSub}>{t.verifyHint}</Text><Field label={t.code} icon={ShieldCheck} value={otp} onChangeText={setOtp} keyboardType="number-pad"/>
            {!!notice&&<Text style={s.notice}>{notice}</Text>}<Pressable onPress={resendCode} style={s.textAction}><Text style={s.inlineLink}>{t.resend}</Text></Pressable>
          </> : screen==="forgot" ? <>
            <Text style={s.formSub}>{t.chooseChannel}</Text>
            <View style={{flexDirection:"row",gap:10}}>
              <Pressable onPress={()=>setChannel("email")} style={[s.secondary,{flex:1,backgroundColor:channel==="email"?C.gold:C.white}]}><Text style={[s.secondaryText,{color:channel==="email"?C.navy:C.ink}]}>{t.emailChannel}</Text></Pressable>
              <Pressable onPress={()=>setChannel("sms")} style={[s.secondary,{flex:1,backgroundColor:channel==="sms"?C.gold:C.white}]}><Text style={[s.secondaryText,{color:channel==="sms"?C.navy:C.ink}]}>{t.smsChannel}</Text></Pressable>
            </View>
            {channel==="email" ? <Field label={t.email} icon={Mail} value={form.email} onChangeText={(v:string)=>set("email",v)} keyboardType="email-address"/> : <Field label={t.phone} icon={Phone} value={form.phone} onChangeText={(v:string)=>set("phone",v)} keyboardType="phone-pad"/>}
          </>
          : screen==="reset" ? <><Field label={t.code} icon={ShieldCheck} value={otp} onChangeText={setOtp} keyboardType="number-pad"/><Field label={t.newPassword} icon={LockKeyhole} value={resetPassword} onChangeText={setResetPassword} secureTextEntry={!showPassword}/>{!!notice&&<Text style={s.notice}>{notice}</Text>}<Pressable onPress={async()=>{if(busy)return;try{setBusy(true);await request("/password/forgot",{destination:resetDestination,channel});setNotice(t.sent);}catch(e:any){Alert.alert("Ethio One",e?.message||"Could not resend code.");}finally{setBusy(false);}}} style={s.textAction}><Text style={s.inlineLink}>{t.resend}</Text></Pressable></>
          : <><Text style={s.accountWelcome}>{t.accountReady}, {accountName}</Text>
            <View style={s.accountInfoCard}>
              <Text style={s.accountInfoLabel}>{t.profileId}</Text><Text style={s.accountInfoValue}>{accountProfile?.user?.ethioId||"—"}</Text>
              <Text style={s.accountInfoLabel}>{t.identityStatus}</Text><Text style={s.accountInfoValue}>{(({unverified:t.statusUnverified,pending_review:t.statusPending,verified:t.statusVerified,needs_more_info:t.statusMoreInfo,rejected:t.statusRejected} as any)[accountProfile?.user?.identityVerificationStatus||"unverified"])||t.statusUnverified}</Text>
              {["unverified","needs_more_info"].includes(accountProfile?.user?.identityVerificationStatus||"unverified")&&<><Text style={s.identityRequestHelp}>{t.identityRequestHelp}</Text><Pressable onPress={requestIdentityVerification} disabled={busy} style={({pressed})=>[s.identityRequestButton,(pressed||busy)&&{opacity:.65}]}><Text style={s.identityRequestButtonText}>{busy?"...":t.identityRequest}</Text><ArrowRight size={16} color={C.white}/></Pressable></>}
              <Text style={s.accountInfoLabel}>{t.profileEmail}</Text><Text style={s.accountInfoValue}>{accountProfile?.user?.email||"—"}</Text>
              <Text style={s.accountInfoLabel}>{t.profilePhone}</Text><Text style={s.accountInfoValue}>{accountProfile?.user?.phone||"—"}</Text>
              <View style={s.contactVerificationCard}>
                <Text style={s.contactVerificationTitle}>{t.contactVerification}</Text>
                <View style={s.contactVerificationRow}><View style={{flex:1}}><Text style={s.accountInfoLabel}>{t.profileEmail}</Text><Text style={s.accountInfoValue}>{accountProfile?.user?.email||"—"}</Text><Text style={s.contactStatus}>{accountProfile?.user?.emailVerified?t.verified:t.notVerified}</Text></View>{!accountProfile?.user?.emailVerified&&!!accountProfile?.user?.email&&<Pressable onPress={()=>startContactVerification("email")} disabled={busy} style={s.contactVerifyButton}><Text style={s.contactVerifyButtonText}>{t.verifyContact}</Text></Pressable>}</View>
                <View style={s.contactVerificationRow}><View style={{flex:1}}><Text style={s.accountInfoLabel}>{t.profilePhone}</Text><Text style={s.accountInfoValue}>{accountProfile?.user?.phone||"—"}</Text><Text style={s.contactStatus}>{accountProfile?.user?.phoneVerified?t.verified:t.notVerified}</Text></View>{!accountProfile?.user?.phoneVerified&&!!accountProfile?.user?.phone&&<Pressable onPress={()=>startContactVerification("sms")} disabled={busy} style={s.contactVerifyButton}><Text style={s.contactVerifyButtonText}>{t.verifyContact}</Text></Pressable>}</View>
                {contactChallengeChannel&&<View style={s.contactCodePanel}><Text style={s.contactCodeHint}>{t.contactCodeHint} {contactDestination}</Text><TextInput value={contactCode} onChangeText={v=>setContactCode(v.replace(/[^0-9]/g,"").slice(0,6))} keyboardType="number-pad" maxLength={6} placeholder="000000" placeholderTextColor={C.muted} style={s.contactCodeInput}/><Pressable onPress={confirmContactVerification} disabled={busy} style={s.contactConfirmButton}><Text style={s.contactConfirmButtonText}>{busy?"...":t.confirmCode}</Text></Pressable></View>}
              </View>
              <Text style={s.accountInfoLabel}>{t.profileLocation}</Text><Text style={s.accountInfoValue}>{[accountProfile?.user?.profile?.city,accountProfile?.user?.profile?.region,accountProfile?.user?.profile?.country].filter(Boolean).join(", ")||"Ethiopia"}</Text>
              <Text style={s.accountInfoLabel}>{t.rolesLabel}</Text><View style={s.roleRow}>{accountRoles.map((role:any)=><View key={role.role_key} style={s.rolePill}><Text style={s.roleText}>{role.display_name}</Text></View>)}</View>
              <View style={s.planPanel}>
                <View style={s.planHeader}><Text style={s.planTitle}>{t.planTitle}</Text><Text style={s.planBadge}>{entitlements?(entitlements.planKey==="premium"?t.premiumPlan:t.freePlan):t.planUnknown}</Text></View>
                {entitlements ? <><View style={s.planStats}>
                  <View style={s.planStat}><Text style={s.planNumber}>{entitlements.modules.filter((m:any)=>m.available).length}</Text><Text style={s.planStatLabel}>{t.availableServices}</Text></View>
                  <View style={s.planStat}><Text style={s.planNumber}>{entitlements.modules.filter((m:any)=>!m.available).length}</Text><Text style={s.planStatLabel}>{t.lockedServices}</Text></View>
                </View><Text style={s.planFootnote}>{t.coreFree}</Text></> : <Text style={s.planFootnote}>{t.entitlementsUnavailable}</Text>}
              </View>
              <Pressable onPress={()=>loadAccount().catch(()=>{})} style={s.refreshAccount}><Text style={s.refreshAccountText}>{t.profileRefresh}</Text></Pressable>
            </View>
            <View style={s.notificationsCard}><Text style={s.notificationsTitle}>{t.notificationsLabel}</Text>
              {accountNotifications.length?accountNotifications.map((item:any)=><View key={item.id} style={s.notificationItem}><Text style={s.notificationHeading}>{item.title}</Text><Text style={s.notificationBody}>{item.body}</Text></View>):<Text style={s.notificationEmpty}>{t.noNotifications}</Text>}
            </View>
            <View style={s.telegramCard}><View style={s.telegramHeading}><View style={s.telegramIcon}><MessageCircle size={20} color={C.navy}/></View><Text style={s.telegramTitle}>{t.telegramTitle}</Text></View><Text style={s.telegramDesc}>{t.telegramDesc}</Text><Pressable onPress={startTelegramLink} disabled={busy} style={({pressed})=>[s.telegramButton,(pressed||busy)&&{opacity:.65}]}><Text style={s.telegramButtonText}>{busy?"...":t.telegramButton}</Text><ArrowRight size={17} color={C.white}/></Pressable></View></>}
          {screen!=="account"&&<PrimaryButton title={busy?"...":t.continue} onPress={submitAction}/>}
          {screen==="signin"&&<Pressable onPress={()=>setScreen("forgot")} style={s.textAction}><Text style={s.inlineLink}>{t.forgot}</Text></Pressable>}
          {screen==="account"&&<Pressable style={s.secondary} onPress={signOut}><Text style={s.secondaryText}>{t.logout}</Text></Pressable>}
        </>}
        <Text style={s.footer}>ETHIO ONE  ·  {langLabel}</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

const s = StyleSheet.create({
  safe:{flex:1,backgroundColor:C.navy2}, page:{flexGrow:1,paddingHorizontal:24,paddingTop:12,paddingBottom:24},
  topbar:{height:52,flexDirection:"row",alignItems:"center",justifyContent:"space-between"},
  brand:{flexDirection:"row",alignItems:"center",gap:9},brandMark:{width:38,height:38,borderRadius:12,backgroundColor:C.navy,alignItems:"center",justifyContent:"center",shadowColor:C.navy,shadowOpacity:.2,shadowRadius:8,shadowOffset:{width:0,height:4},elevation:4,overflow:"hidden"},brandMarkImage:{width:32,height:32},brandName:{fontSize:15,fontWeight:"900",letterSpacing:1.5,color:C.white},
  language:{flexDirection:"row",alignItems:"center",gap:6,paddingHorizontal:11,paddingVertical:8,borderRadius:20,backgroundColor:"#123B6C",borderWidth:1,borderColor:"rgba(217,169,40,.55)"},languageText:{fontSize:12,fontWeight:"800",color:C.white},
  hero:{backgroundColor:"#082B59",borderRadius:30,marginTop:20,minHeight:405,alignItems:"center",justifyContent:"center",paddingHorizontal:22,paddingVertical:34,overflow:"hidden",borderWidth:1,borderColor:"rgba(217,169,40,.62)",shadowColor:"#061E3D",shadowOpacity:.24,shadowRadius:24,shadowOffset:{width:0,height:14},elevation:10},
  orbitOne:{position:"absolute",width:280,height:280,borderRadius:140,borderWidth:1,borderColor:"rgba(255,255,255,.08)",top:-115,right:-105},orbitTwo:{position:"absolute",width:220,height:220,borderRadius:110,borderWidth:1,borderColor:"rgba(217,169,40,.18)",bottom:-115,left:-80},
  heroLogoOuter:{width:88,height:88,borderRadius:44,backgroundColor:"rgba(255,255,255,.06)",alignItems:"center",justifyContent:"center",marginBottom:18,borderWidth:1,borderColor:"rgba(217,169,40,.45)"},heroLogoRing:{width:68,height:68,borderRadius:34,borderWidth:1,borderColor:"rgba(255,255,255,.34)",alignItems:"center",justifyContent:"center"},heroLogoImage:{width:54,height:54},
  eyebrow:{fontSize:10,fontWeight:"800",letterSpacing:2.7,color:"#D7E0ED",marginBottom:12},heroTitle:{fontSize:54,lineHeight:55,fontWeight:"900",letterSpacing:3,color:C.white,textAlign:"center"},tagline:{fontSize:18,fontWeight:"800",color:C.white,marginTop:14,textAlign:"center"},intro:{fontSize:13,lineHeight:20,color:"#D5DFEC",textAlign:"center",marginTop:9,maxWidth:280},
  serviceHeading:{width:"100%",alignItems:"center",marginTop:27,marginBottom:13},serviceTitle:{fontSize:14,fontWeight:"900",color:C.white},serviceCaption:{fontSize:10,color:"#C9D5E4",marginTop:4},serviceGrid:{width:"100%",flexDirection:"row",flexWrap:"wrap",justifyContent:"center",gap:8},serviceCard:{width:"22.5%",maxWidth:84,minHeight:78,borderRadius:13,backgroundColor:"rgba(255,255,255,.97)",alignItems:"center",justifyContent:"center",paddingHorizontal:4,paddingVertical:9},serviceIcon:{width:35,height:35,borderRadius:11,alignItems:"center",justifyContent:"center",marginBottom:6},serviceName:{fontSize:8.5,fontWeight:"800",color:C.ink,textAlign:"center"},serviceStatus:{fontSize:6.2,fontWeight:"800",color:"#8A6A18",textAlign:"center",marginTop:4},serviceStatusActive:{color:"#17633B"},
  welcomeActions:{marginTop:22,gap:11},primary:{minHeight:56,borderRadius:17,backgroundColor:C.gold,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:12,borderWidth:1,borderColor:"#F1D477",shadowColor:C.gold,shadowOpacity:.2,shadowRadius:12,shadowOffset:{width:0,height:6},elevation:4},primaryText:{fontSize:15,fontWeight:"900",color:C.navy2},secondary:{height:52,borderRadius:16,borderWidth:1.5,borderColor:C.navy,alignItems:"center",justifyContent:"center",backgroundColor:C.white},secondaryText:{fontSize:15,fontWeight:"800",color:C.navy},bottomPrompt:{textAlign:"center",fontSize:12,color:"#C7D3E2",marginTop:4},inlineLink:{fontWeight:"900",color:C.gold},
  trust:{flexDirection:"row",alignItems:"center",justifyContent:"center",gap:8,marginTop:22},trustText:{fontSize:11,fontWeight:"700",color:"#C7D3E2"},footer:{textAlign:"center",fontSize:9,fontWeight:"800",letterSpacing:2,color:"#A0AABA",marginTop:26},
  back:{flexDirection:"row",alignItems:"center",gap:8,marginTop:18},backText:{fontSize:13,fontWeight:"700",color:C.gold},formHeading:{marginTop:24,marginBottom:22},formBadge:{width:48,height:48,borderRadius:16,backgroundColor:C.navy,alignItems:"center",justifyContent:"center",marginBottom:14},formTitle:{fontSize:27,fontWeight:"900",color:C.white},formSub:{fontSize:13,lineHeight:20,color:"#C7D3E2",marginTop:6},
  field:{marginBottom:14},label:{fontSize:12,fontWeight:"800",color:"#F3F6FA",marginBottom:7},inputWrap:{height:52,borderRadius:14,borderWidth:1,borderColor:"rgba(217,169,40,.35)",backgroundColor:"#10345F",flexDirection:"row",alignItems:"center",paddingHorizontal:14,gap:10},input:{flex:1,fontSize:14,color:C.white,paddingVertical:0},passwordToggle:{flexDirection:"row",alignItems:"center",gap:4},passwordToggleText:{fontSize:10,fontWeight:"900",color:C.gold},
  channelRow:{marginBottom:14},channelOptions:{flexDirection:"row",gap:8,marginTop:8},channelOption:{flex:1,padding:12,borderRadius:12,borderWidth:1,borderColor:C.line,alignItems:"center",backgroundColor:C.white,flexDirection:"row",justifyContent:"center"},channelActive:{borderColor:C.navy,backgroundColor:C.pale},channelText:{fontSize:12,fontWeight:"700",color:C.muted,marginLeft:7},channelTextActive:{color:C.navy},notice:{fontSize:12,color:"#8BE0B9",marginBottom:10},emailOnlyNote:{fontSize:11,lineHeight:17,color:C.muted,backgroundColor:C.pale,borderRadius:10,padding:11,marginVertical:8},textAction:{paddingVertical:14,alignItems:"center"},accountWelcome:{fontSize:22,fontWeight:"900",color:C.white,marginVertical:20},accountInfoCard:{marginTop:12,padding:18,borderRadius:18,backgroundColor:C.white,borderWidth:1,borderColor:"#E6D39B"},accountInfoLabel:{fontSize:10,fontWeight:"800",color:C.muted,marginTop:10},accountInfoValue:{fontSize:14,fontWeight:"800",color:C.navy,marginTop:3},roleRow:{flexDirection:"row",flexWrap:"wrap",gap:7,marginTop:8},rolePill:{paddingHorizontal:10,paddingVertical:6,borderRadius:20,backgroundColor:"#F4EACB"},roleText:{fontSize:11,fontWeight:"800",color:C.navy},planPanel:{marginTop:18,padding:14,borderRadius:14,backgroundColor:"#F5F7FA",borderWidth:1,borderColor:"#E7EBF1"},planHeader:{flexDirection:"row",alignItems:"center",justifyContent:"space-between"},planTitle:{fontSize:12,fontWeight:"900",color:C.navy},planBadge:{fontSize:10,fontWeight:"900",color:C.navy,backgroundColor:"#F4EACB",paddingHorizontal:10,paddingVertical:5,borderRadius:12},planStats:{flexDirection:"row",gap:10,marginTop:12},planStat:{flex:1,padding:10,borderRadius:10,backgroundColor:C.white},planNumber:{fontSize:20,fontWeight:"900",color:C.navy},planStatLabel:{fontSize:9,lineHeight:13,color:C.muted,marginTop:3},planFootnote:{fontSize:10,lineHeight:15,color:C.muted,marginTop:10},contactVerificationCard:{marginTop:16,padding:15,borderRadius:18,backgroundColor:"#F7F9FC",borderWidth:1,borderColor:C.line},contactVerificationTitle:{fontSize:14,fontWeight:"900",color:C.navy,marginBottom:10},contactVerificationRow:{flexDirection:"row",alignItems:"center",paddingVertical:10,borderBottomWidth:1,borderBottomColor:C.line},contactStatus:{fontSize:11,fontWeight:"700",color:C.muted,marginTop:3},contactVerifyButton:{minHeight:42,paddingHorizontal:14,borderRadius:12,backgroundColor:C.navy,alignItems:"center",justifyContent:"center"},contactVerifyButtonText:{fontSize:12,fontWeight:"800",color:C.white},contactCodePanel:{marginTop:12,padding:12,borderRadius:14,backgroundColor:C.white,borderWidth:1,borderColor:C.line},contactCodeHint:{fontSize:12,color:C.muted,lineHeight:18},contactCodeInput:{height:50,marginTop:10,borderWidth:1,borderColor:C.line,borderRadius:12,paddingHorizontal:14,fontSize:20,fontWeight:"900",letterSpacing:7,color:C.ink,textAlign:"center"},contactConfirmButton:{height:48,marginTop:10,borderRadius:12,backgroundColor:C.gold,alignItems:"center",justifyContent:"center"},contactConfirmButtonText:{fontSize:13,fontWeight:"900",color:C.navy2},refreshAccount:{marginTop:14,alignSelf:"flex-start",paddingVertical:8},refreshAccountText:{fontSize:12,fontWeight:"900",color:"#A77A0B"},notificationsCard:{marginTop:14,padding:18,borderRadius:18,backgroundColor:C.white,borderWidth:1,borderColor:C.line},notificationsTitle:{fontSize:15,fontWeight:"900",color:C.navy,marginBottom:8},notificationItem:{paddingVertical:10,borderBottomWidth:1,borderBottomColor:C.line},notificationHeading:{fontSize:13,fontWeight:"800",color:C.ink},notificationBody:{fontSize:12,lineHeight:18,color:C.muted,marginTop:3},notificationEmpty:{fontSize:12,color:C.muted,paddingVertical:12},
  identityRequestHelp:{fontSize:11,lineHeight:17,color:C.muted,marginTop:8},identityRequestButton:{marginTop:10,minHeight:44,borderRadius:12,backgroundColor:C.navy,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:8,paddingHorizontal:12},identityRequestButtonText:{fontSize:12,fontWeight:"800",color:C.white},
  telegramCard:{marginTop:22,padding:18,borderRadius:20,backgroundColor:C.white,borderWidth:1,borderColor:"#E6D39B",shadowColor:C.navy,shadowOpacity:.08,shadowRadius:16,shadowOffset:{width:0,height:8},elevation:3},telegramHeading:{flexDirection:"row",alignItems:"center",gap:10},telegramIcon:{width:38,height:38,borderRadius:12,backgroundColor:C.pale,alignItems:"center",justifyContent:"center"},telegramTitle:{fontSize:15,fontWeight:"900",color:C.navy},telegramDesc:{fontSize:12,lineHeight:19,color:C.muted,marginTop:10},telegramButton:{marginTop:15,minHeight:48,borderRadius:13,backgroundColor:C.navy,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:9},telegramButtonText:{fontSize:13,fontWeight:"800",color:C.white},
  termsRow:{flexDirection:"row",alignItems:"center",gap:10,marginVertical:12},checkbox:{width:21,height:21,borderRadius:6,borderWidth:1.5,borderColor:"#B8C2D0",alignItems:"center",justifyContent:"center"},checkboxOn:{backgroundColor:C.navy,borderColor:C.navy},termsText:{flex:1,fontSize:11,lineHeight:17,color:"#C7D3E2"},previewNote:{fontSize:11,lineHeight:17,color:C.muted,textAlign:"center",marginTop:14}
});
