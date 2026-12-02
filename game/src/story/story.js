// AUTO-EXTRACTED from nobody-saw-anything-explainer.html (story data). Edit the story here.
/* ================= DATA ================= */
const AWARD_BY_TYPE = {EVIDENCE:"🧹 The Cleaner", LIES:"🎭 The Liar", FRAMING:"🎯 The Framer", PRESSURE:"🤐 The Silencer"};
const BOT_NAMES = ["Aziz","Yasmine","Rayen","Salma","Firas","Eya","Malek","Amira","Oussama","Lina","Skander","Ons","Hamza","Rania","Youssef","Nada","Wassim","Chaima","Iheb","Sarra","Ghassen","Fatma","Adam","Hiba"];
const COLORS = ["#e5484d","#f2b544","#3ec6d8","#b794ff","#5fcf80","#ffa94d","#ff7ab6","#7aa2ff","#c9a27a","#8bd3c7"];
const OUTFITS = ["white jacket","red dress","black hoodie","gold sequin top"];

function br(v, cond, a, b, label){
  if (v.script) return `<span class="branch">If ${label}:</span> ${a}<br><span class="branch">Otherwise:</span> ${b}`;
  return cond ? a : b;
}
function val(x, v){ return typeof x === "function" ? x(v) : x; }
function outfit(v){ return v.script ? "[the outfit the class chose]" : v.outfit; }
function suspectLine(v){
  if (v.script) return "<span class='branch'>+ one line about whoever has the highest suspicion score</span>";
  const m = Math.max(v.sami, v.nour);
  if (m === 0) return "Nobody looks at anybody.";
  if (v.sami === m) return v.planted ? "Sami's backpack is on the table. Open. The phone is inside." : "Sami stares at the floor. “I never went in,” he keeps whispering.";
  return "Nour sits very still, her hands deep in her cardigan pockets. She hasn't looked at you once.";
}
/** The picture for suspectLine(v): same rule, so the picture always matches the words. */
function suspectImg(v){
  const m = Math.max(v.sami, v.nour);
  if (m === 0) return "N_NOBODY";
  if (v.sami === m) return v.planted ? "N_BACKPACKTABLE" : "N_SAMIFLOOR";
  return "N_NOURSTATEMENT";
}

const WARM = [
 {q:"It's your 21st birthday. What are you wearing?",
  opts:["A white jacket","A red dress","A black hoodie","A gold sequin top"], w:[3,3,2,2],
  fx:(v,i)=>{ v.outfit = OUTFITS[i]; },
  out:i=>`Iconic. Nour films you in the ${OUTFITS[i]} for her story. 🔥 Forty people like it in two minutes.`},
 {q:"What does the cake say?",
  opts:["“21 & Fabulous”","“Still Not Graduated”","“Sami Owes Everyone Money”","“Trust No One”"], w:[2,2,3,2], shortSkip:true,
  out:i=>["Classic. Nour cries a little. Yassine takes forty photos of it.","Your mother would be furious. The whole room screams laughing.","Everyone laughs. Sami laughs. <b>Yassine doesn't.</b>","Weird choice. Everyone laughs. Nobody knows why you picked it."][i]}
];

const PROLOGUE = [
 "Midnight. The music is too loud. Nour is filming everything for her stories.",
 "Sami and Yassine are shouting in the kitchen. Something about money.",
 "Sami storms out. Yassine doesn't follow him.",
 "You go up to the rooftop for some air. The wind is cold.",
 "And then —",
 "<b>SUNDAY. 7:40 AM.</b> Nour is screaming.",
 "Yassine is lying at the bottom of the back staircase. He isn't moving.",
 "You are <b>Meriem</b>. Your house. Your party. Your friend. <b>Find out what happened.</b>"
];

const CHAPTERS = [
 {n:1, title:"Ten Minutes", clock:"7:45",
  lines:v=>["Nour called the police. They're ten minutes away.",
    "Sami arrives first, out of breath, still in last night's jersey. Nour sits on the stairs, her phone shaking in her hands.",
    "You look up at the rooftop. Bottles. Broken glass. The party is still everywhere.",
    "Ten minutes."],
  q:"The police arrive in 10 minutes. What do you do first?",
  opts:[
   {t:"Clean the rooftop so the police don't think we were all drunk.", p:300, type:"EVIDENCE", fx:v=>{v.rooftop=true},
    out:"You sweep the rooftop fast. Broken glass. A bottle. A few small white beads by the railing. You put the beads in your pocket.",
    reveal:"You cleaned a crime scene. The beads in your pocket came from your own bracelet.", crime:"Destroying evidence at a crime scene"},
   {t:"Gather everyone inside: nobody goes out, nobody talks to the police alone.", p:200, type:"PRESSURE",
    out:"Everyone sits in the living room. Nobody argues. You're good at this. You keep your eyes on the back window.",
    reveal:"You made sure no witness talked to the police alone.", crime:"Obstructing the investigation (controlling witnesses)"},
   {t:"Search Yassine's pockets for his phone. Maybe it explains something.", p:250, type:"EVIDENCE",
    out:"Wallet. Keys. No phone. “Where's his phone?” Sami asks. You don't answer.",
    reveal:"You searched his pockets for a phone you'd thrown into the hedge yourself.", crime:"Tampering with a crime scene"},
   {t:"Wait at the gate for the police. Don't touch anything.", p:0, type:"HONEST",
    out:"You stand at the gate. You touch nothing. You don't look up at the rooftop. Not once.",
    reveal:"You didn't touch anything. You didn't need to. You'd done it all last night.", crime:null}
  ],
  hook:"Nour looks up from her phone. “Guys… I filmed the whole night for my stories. If something happened… it's on my phone.” <b>Your coffee cup hits the floor.</b>"},
 {n:2, title:"The Inspector", clock:"9:00", board:1,
  lines:v=>["Inspector <b>Amira Ben Salah</b>. Calm voice. Small notebook.",
    "The medical examiner speaks quietly to her. She turns to the group: “He fell down the back stairs. But he <b>didn't die right away</b>. Time of death: between 2 and 4 AM. If someone had called an ambulance… he might be alive.”",
    br(v, v.rooftop, "“And someone cleaned the rooftop this morning. Interesting.”", "“We found broken glass up there. And these.” She holds up a small bag of <b>white beads</b>.", "the class cleaned the rooftop in Ch 1"),
    "She looks at you. “Your house, Meriem. Who was the last person to see Yassine alive?”"],
  q:"Who was the last person to see Yassine alive?",
  opts:[
   {t:"“Sami. They were fighting in the kitchen about money.”", p:300, type:"FRAMING", fx:v=>{v.sami++},
    out:"The Inspector writes SAMI and underlines it twice. “That was at MIDNIGHT!” Sami shouts. Nobody listens.",
    reveal:"You pointed the police at Sami.", crime:"False accusation"},
   {t:"“Nour. She found him… a little too fast.”", p:300, type:"FRAMING", fx:v=>{v.nour++},
    out:"The Inspector writes NOUR. Nour's coffee stops halfway to her mouth.",
    reveal:"You pointed the police at your best friend before lunch.", crime:"False accusation"},
   {t:"“I don't know. I was in the kitchen with Nour all night.”", p:200, type:"LIES",
    out:"Nour opens her mouth… closes it. Then she nods. “Yes. With me.” Just like that.",
    reveal:"You gave yourself a false alibi, and Nour lied for you without blinking.", crime:"False alibi (lying to police)"},
   {t:"“I saw him on the rooftop around 1 AM.”", p:0, type:"HONEST",
    out:"“I saw him on the rooftop,” you say. “…Around midnight. Maybe earlier.” The Inspector writes it down: <i>midnight</i>.",
    reveal:"You told the truth, and changed the time.", crime:null}
  ],
  hook:"The medical examiner calls the Inspector back. “One more thing. There's a <b>second wound</b> on the back of his head. Older. Someone hit him hours before he fell.” <b>Every head in the room turns to Sami.</b>",
  note:"Even the honest option gets bent: Meriem moves the time. Every time the class picks the truth, she shifts it a little. That's a clue."},
 {n:3, title:"Who's Lying?", clock:"11:00",
  lines:v=>["The Inspector reads you two statements.",
    "<b>SAMI:</b> “We argued at midnight. Just words. I left at 12:30 and walked home. I never came back.”",
    "<b>NOUR:</b> “I was inside all night. I went to bed around two. I didn't hear anything.”",
    "“One of them is lying,” the Inspector says. “Maybe both. You know them, Meriem. Who?”"],
  q:"Who's lying?",
  opts:[
   {t:"Sami. “Just words”? Look at the head wound.", p:300, type:"FRAMING", fx:v=>{v.sami++},
    out:"The Inspector writes SAMI again. Sami goes white.",
    reveal:"You told the police Sami's fight was more than words.", crime:"False accusation"},
   {t:"Nour. She's hiding something.", p:350, type:"FRAMING", fx:v=>{v.nour++},
    out:"Nour turns to you, very slowly. “Meriem?” That's all she says. It's enough.",
    reveal:"You threw your best friend to the police. She was lying, but she was lying for you.", crime:"False accusation (to protect yourself)"},
   {t:"Nobody. He was drunk and he fell. That's all.", p:250, type:"LIES",
    out:"“Drunk?” The Inspector raises an eyebrow. “His blood test will tell us. It usually does.”",
    reveal:"You told the police it was just a drunk fall.", crime:"Misleading the police"},
   {t:"I can't tell. Check their alibis, not my opinion.", p:0, type:"HONEST",
    out:"The Inspector nods slowly. “Good answer.” She opens her laptop.",
    reveal:"You said “check their alibis”. Nobody checked yours.", crime:null}
  ],
  hook:"The Inspector turns her laptop around: Sami's phone location history. <b>00:31</b>: leaves your house. <b>01:50 to 02:06</b>: <b>standing outside your front gate.</b> <b>Sami came back.</b> Sami goes grey. “I… I came back to apologise. I never went in. I swear.”",
  note:"Both statements are lies, and both matter: Sami's lie explodes right here, Nour's in the post-credits twist."},
 {n:4, title:"The Bracelet", clock:"12:00", board:2, mode:"hotseat", glitch:true,
  lines:v=>["Noon. Nour sits next to you with two coffees. She's quiet for a long time.",
    "“Meriem… where's your bracelet? The white one I gave you. It's in all my videos from last night.”",
    "She's looking at your wrist. A fresh scratch. Long. Red.",
    "Then Nour turns to the room… and <b>points at one of you</b>."],
  q:"Nour is looking at your wrist. What do you tell her?",
  opts:[
   {t:"“Sami ripped it off when he was drunk. Ask him.”", p:300, type:"FRAMING", fx:v=>{v.sami++},
    out:"Nour looks at you for a long moment. “Sami left at half past twelve, Meriem. You had it at one. It's in my videos.”",
    reveal:"You blamed Sami for your own bracelet.", crime:"False accusation"},
   {t:"“I cut myself cleaning up the glass this morning.”", p:200, type:"LIES",
    out:v=>br(v, v.rooftop, "“Oh. Okay.” Nour smiles. It isn't a real smile.", "“But you didn't clean anything this morning, Meriem. I was with you the whole time.”", "the class cleaned the rooftop in Ch 1"),
    reveal:"You lied about the scratch Yassine gave you when he grabbed your wrist.", crime:"Lying to cover up a crime"},
   {t:"“Nour… did YOU see anything last night?”", p:250, type:"PRESSURE",
    out:"She looks at you for a long time. “I saw a lot of things last night, Meriem.” She doesn't explain.",
    reveal:"You asked Nour what she'd seen. She'd seen everything.", crime:"Pressuring a witness"},
   {t:"“Let's tell the Inspector everything. Together.”", p:0, type:"HONEST",
    out:"Nour squeezes your hand. “Okay. After lunch.” You nod. Lunch takes a very long time.",
    reveal:"You promised the truth “after lunch”. Lunch never ended.", crime:null}
  ],
  hook:"The projector flickers. For half a second: a black-and-white staircase. A timestamp: <b>01:12</b>. Then nothing. <i>Did anyone else see that?</i>",
  note:"🔥 <b>Hot seat</b>: a random student's face fills the screen and <i>their</i> answer decides the story. This is also the <b>point of knowledge</b> for the verdict: bracelet, beads, scratch."},
 {n:5, title:"The Confession", clock:"15:00",
  lines:v=>["3 PM. Through the window you watch the Inspector question Sami in the garden. He's crying.",
    "Then he walks inside. Everyone goes quiet.",
    "<b>SAMI:</b> “It was me. At midnight I hit him. He fell against the fridge. Then I came back at two and stood outside like a coward. I didn't go in. If I'd gone in… <b>I killed him.</b>”",
    "The Inspector looks at you. “You were in the kitchen at midnight, Meriem. Is that what happened?”"],
  q:"Sami just confessed. What do you say?",
  opts:[
   {t:"“Yes. I saw Sami hit him. Hard.”", p:400, type:"FRAMING", fx:v=>{v.sami+=2},
    out:"Sami stares at you. “You… saw that?” Handcuffs click. Sami doesn't fight.",
    reveal:"You backed up a false confession. Sami left in handcuffs.", crime:"False testimony against an innocent person"},
   {t:"Say nothing. Let him take it.", p:250, type:"LIES",
    out:"You look at the floor. The silence does the work for you. The Inspector takes out the handcuffs.",
    reveal:"You watched an innocent man confess to your crime, and said nothing.", crime:"Letting an innocent person take the blame"},
   {t:"“Ask Nour. She was in the kitchen too.”", p:300, type:"FRAMING", fx:v=>{v.nour++},
    out:"Every head turns to Nour. “I… I was getting ice,” she says. Her hands are shaking. The Inspector writes something down.",
    reveal:"You dragged your best friend into Sami's confession.", crime:"False accusation"},
   {t:"“That was at midnight. Yassine was fine after. Sami didn't kill him.”", p:0, type:"HONEST",
    out:"The Inspector closes her notebook. “She's right, Sami. He was alive after 2 AM. Your punch didn't kill him.” Then she turns to you. “So, Meriem… what happened after midnight?”",
    reveal:"You saved Sami, and the Inspector turned to look at you.", crime:null}
  ],
  hook:"The Inspector's phone rings. <b>Fares</b>, the club president. She listens. Hangs up. “Yassine messaged Fares at 1:03 AM. He was going to <b>expose someone</b> tonight.” She looks around the room. “Somebody in this house had a very good reason.”",
  note:"Legal gold: a <b>false confession</b> (a confession isn't proof) and <b>causation</b> (Sami's punch is assault, but it didn't cause the death)."},
 {n:6, title:"The Buzzing Bag", clock:"20:00", board:3,
  lines:v=>["Evening. You go up to your room to change.",
    "Something is buzzing in your bag.",
    "At the very bottom: <b>Yassine's phone</b>. Cracked screen. 7% battery. 23 missed calls from his mother.",
    "Stuck to the back, a yellow note. Capital letters: <b style='color:var(--red)'>I SAW YOU.</b>",
    "“Someone put this here,” you whisper. “Someone wants me to look guilty.”"],
  q:"Yassine's phone is in your bag, with a note: I SAW YOU. What do you do?",
  opts:[
   {t:"Slip it into Sami's backpack.", p:400, type:"FRAMING", fx:v=>{v.sami+=2; v.planted=true},
    out:"Sami's backpack is by the door. Zip. Done. Ten minutes later, a police officer picks it up.",
    reveal:"You planted the victim's phone on an innocent man.", crime:"Planting evidence on an innocent person"},
   {t:"Throw it into the sea from the rooftop.", p:400, type:"EVIDENCE",
    out:"A long throw. A small splash. Gone. The note goes in the toilet.",
    reveal:"You threw the victim's phone into the sea.", crime:"Destroying evidence"},
   {t:"Unlock it and read the last messages first.", p:200, type:"EVIDENCE",
    out:"Unread messages from <b>Sami</b>. <span class='msg'>01:52 I'm outside bro</span> <span class='msg'>01:58 I'm sorry. Please come out.</span> <span class='msg'>02:02 ok. tomorrow then.</span> He was lying twenty metres away. You delete the conversation.",
    reveal:"You read Sami's apology to a dying man, and deleted it.", crime:"Tampering with evidence"},
   {t:"Take it to the Inspector. Now.", p:0, type:"HONEST",
    out:"You walk down the stairs with the phone in your hand. Halfway down, you stop. You turn around. The phone goes back in the bag.",
    reveal:"You walked halfway to the truth, and turned around.", crime:null}
  ],
  hook:"Downstairs, the Inspector is on the phone: “…the neighbour has a <b>camera</b>? Facing the <b>back staircase</b>? Send me everything. Tonight.”",
  note:"The narration never says Meriem <i>didn't</i> put the phone there. Who wrote I SAW YOU? That's answered in the post-credits."},
 {n:7, title:"The Arrest", clock:"22:00", mode:"rapid",
  lines:v=>["10 PM. Everyone in the living room.",
    "“I'm making an arrest tonight,” the Inspector says. “Meriem, you've helped me all day. One name. <b>You have thirty seconds.</b>”",
    suspectLine(v),
    "The clock starts now."],
  q:"One name. Who does the Inspector arrest?",
  opts:[
   {t:"Sami: the punch, the lies, he came back.", p:500, type:"FRAMING", fx:v=>{v.accused="Sami"},
    out:"“Thank you, Meriem.” The Inspector walks towards <b>Sami</b>… then stops. Her phone buzzes. A video file. “One moment. Your neighbour just sent me something.”",
    reveal:"You almost sent Sami to prison for your crime.", crime:"Perverting the course of justice (false accusation)"},
   {t:"Nour: she found him, and she's hiding something.", p:500, type:"FRAMING", fx:v=>{v.accused="Nour"},
    out:"“Thank you, Meriem.” The Inspector walks towards <b>Nour</b>. Nour doesn't move. She just looks at you. Then the Inspector's phone buzzes. A video file. “One moment. Your neighbour just sent me something.”",
    reveal:"You almost sent your best friend to prison for your crime.", crime:"Perverting the course of justice (false accusation)"},
   {t:"Nobody. It was an accident. Close the case.", p:400, type:"LIES",
    out:"“An accident?” The Inspector tilts her head. “Then you won't mind if I watch what your neighbour just sent me.”",
    reveal:"You tried to close the case as a drunk accident.", crime:"Obstructing justice"},
   {t:"Nobody. There isn't enough evidence yet.", p:0, type:"HONEST",
    out:"“Nobody?” The Inspector almost smiles. “Good. Because your neighbour just sent me something.”",
    reveal:"You finally said “nobody”. The camera had already seen everything.", crime:null}
  ],
  note:"⚡ Final vote: count the last ten seconds down out loud!"}
];

const LEAK = {
  msg:"“Tomorrow I tell everyone who stole the club money. But first I'm giving <b>M.</b> one chance to explain. Rooftop.”",
  reveal:k=> k===3 ? "Three of you were told about “M.”. All three stayed silent." : k===0 ? "Three of you were told about “M.”. All three leaked it. Nobody listened." : `${k} of the 3 people told about “M.” stayed silent.`
};

const FOOTAGE = v=>[
 ["01:10:22","Yassine climbs to the rooftop."],
 ["01:10:51",`A girl in a <b>${outfit(v)}</b> follows him. A <b>white bracelet</b> on her wrist.`],
 ["01:11:40","They argue. He shows her something on his phone."],
 ["01:12:05","<b>She pushes him.</b> He grabs her wrist as he falls. The bracelet snaps."],
 ["01:13:30","She comes down. Kneels. <b>He moves his arm.</b> She takes the phone from his hand."],
 ["01:13:52","She throws the phone into the hedge."],
 ["01:14:02","She walks back inside. The music never stopped."],
 ["01:15:47","She goes back up to the rooftop. Picks up small white beads, one by one."],
 ["01:16:10","She turns towards the camera."]
];
const POST = [
 ["02:01:12","The back door opens. Someone else comes out."],
 ["02:01:30","<b>Nour.</b> She sees Yassine. She stops."],
 ["02:01:45","She kneels next to him. <b>He reaches for her hand.</b>"],
 ["02:02:10","Something buzzes in the hedge. She picks it up: his phone."],
 ["02:02:31","She stands. She looks at him for nine seconds."],
 ["02:02:40","She goes back inside."]
];

const JURY = [
 {q:"When Meriem pushed Yassine, what crime was it?",
  opts:["Murder: she intended to kill him","Manslaughter: she didn't intend to kill him","An accident: no crime","Self-defence"],
  dist:[0.35,0.42,0.1,0.13],
  explain:"<b>Every crime has three elements.</b> <b>Legal</b>: a law defines it before the act (principle of legality). <b>Material</b> (<i>actus reus</i>): the act. The camera shows the push. <b>Mental</b> (<i>mens rea</i>): her intent, which the camera can't show. So a court looks at the circumstances: the motive (the club money), the push at the top of the stairs, and what she did <i>after</i>. Leaving him alive and covering it up is evidence of intent."},
 {q:"Nour saw him alive and walked away. What is she guilty of?",
  opts:["Nothing: she didn't push anyone","Failure to assist a person in danger","Accomplice to the murder","Exactly the same as Meriem"],
  dist:[0.2,0.45,0.2,0.15], fullOnly:true,
  explain:"Nour did nothing <i>before or during</i> the push, so she's not an accomplice to the homicide. But at 2:01 he was <b>alive</b> and reached for her hand. Walking away is <b>failure to assist a person in danger</b>: a crime by <i>omission</i>, because doing nothing can be a crime. Taking his phone is <b>concealing evidence</b>. An ambulance at 2:01 might have saved him."},
 {q:"And YOU? Are you legally guilty as her accomplices?",
  opts:["Yes, we all helped her","Only the ones with the highest scores","No, we didn't know","Only after we saw the clues"],
  dist:[0.2,0.18,0.37,0.25],
  explain:"<b>Complicity needs two things:</b> an <b>act of help</b> (✅ all game) and <b>knowledge + intent</b>: you must <i>know</i> you're helping a crime. At the start you didn't know. But there was the scratch, “M.”, the phone with I SAW YOU…<b>From what moment would a court say you knew?</b> And the three who kept the secret: did they know more than the rest?"}
];

const SHOCKS = [
 ["~6","💀","The party is over. Yassine is dead at the bottom of the stairs.",true],
 ["~8","📹","Nour: “I filmed the whole night.”"],
 ["~12","🩸","A second, older head wound: someone hit him hours before."],
 ["~15","📍","Sami's phone location: he came back and stood outside your gate at 2 AM."],
 ["~17","🔥","Hot seat: one student's face on the screen. They answer for everyone."],
 ["~18","📺","The projector glitches: a staircase, 01:12. Then nothing."],
 ["~20","😱","Sami confesses: “It was me.”",true],
 ["~21","📞","“Yassine was going to expose someone tonight.”"],
 ["~22","🤫","Three phones get a secret: “…one chance to explain, M.”"],
 ["~24","📱","The victim's phone is in YOUR bag, with a note: I SAW YOU.",true],
 ["~25","💔","Sami was outside texting “I'm sorry, come out” while Yassine was dying."],
 ["~26","📹","There's a camera on the back staircase."],
 ["~29","👗","The girl on the CCTV wears the outfit YOU chose at the party."],
 ["~30","🫵","MERIEM. You.",true],
 ["~32","⛓","The board flips: your points were Complicity Points.",true],
 ["~34","🎞","Post-credits: Nour saw him alive. The note was hers.",true]
];


export { AWARD_BY_TYPE, BOT_NAMES, COLORS, OUTFITS, br, val, outfit, suspectLine, suspectImg, WARM, PROLOGUE, CHAPTERS, LEAK, FOOTAGE, POST, JURY, SHOCKS };
