// Emojis jusqu'à Emoji 13, sans teintes de peau ni drapeaux de pays (Windows ne les affiche pas).
// Noms et mots-clés : emojibase-data (MIT, © Miles Johnson), d'après Unicode CLDR.
// Une ligne par emoji : emoji|mots français|mots anglais.
export const EMOJI_DATA: [string, string][] = [
  [
    "Visages",
    `😀|visage rieur content dents grand sourire heureux joyeux rire|grinning face cheerful cheery grin happy laugh
😃|visage souriant grands yeux content dents formidable grand sourire|grinning face big eyes awesome grin happy
😄|visage tres souriant yeux rieurs content grand sourire heureux|grinning face smiling eyes eye grin happy
😁|visage souriant yeux rieurs content dents grand sourire heureux|beaming face smiling eyes eye grin grinning
😆|visage souriant yeux plisses ahah bouche content lol mdr|grinning squinting face closed eyes haha hahaha
😅|visage souriant goutte sueur excite froid sourire nerveux stresse|grinning face sweat cold dejected excited mouth
🤣|se rouler par terre rire content drole hilare joyeux|rolling floor laughing crying face funny haha
😂|visage riant larmes content heureux joie lol mdr pleurer|face tears joy crying feels funny haha
🙂|visage leger sourire content heureux souriant emoticone|slightly smiling face happy smile
🙃|tete envers incroyable renversee visage emoticone|upside down face hehe smile
😉|visage faisant clin il blague flirter plaisanter sexy emoticone|winking face flirt heartbreaker sexy slide tease
😊|visage souriant yeux rieurs content heureux rougir satisfait sourire|smiling face eyes blush eye glad satisfied
😇|visage souriant aureole bible ange angelique beni heureux innocent|smiling face halo angel angelic angels blessed
🥰|visage souriant urs je aime adorer aimer amour beguin|smiling face hearts adore crush heart ily
😍|visage souriant yeux forme ur amour amoureux romantique sourire|smiling face heart eyes 143 bae eye
🤩|visage etoiles place yeux grand sourire heureux presse surexcite|star struck excited eyes face grinning smile
😘|visage envoyant bisou amour baiser bise ur bonjour bonne|face blowing kiss adorbs bae flirt heart
😗|visage faisant bisou amour baiser bise embrasser je aime|kissing face 143 date dating flirt ily
☺️|visage souriant content decontracte detendu heureux sourire yeux fermes|smiling face happy outlined relaxed smile
😚|visage faisant bisou yeux fermes baiser bise embrasser rougir|kissing face closed eyes 143 bae blush
😙|visage yeux rieurs faisant bisou amour baiser bise embrasser|kissing face smiling eyes 143 closed date
🥲|visage souriant larme fier heureux reconnaissant smiley soulage touche|smiling face tear glad grateful happy joy
😋|miam bon content delicieux faim heureux langue manger savourer|face savoring food delicious eat full hungry
😛|visage qui tire langue cool genial super emoticone|face tongue awesome cool nice party stuck
😜|visage qui tire langue fait clin il amusant blague|winking face tongue crazy epic eye funny
🤪|tete fou grand large oeil petit folle yeux fous|zany face crazy eye eyes goofy large
😝|visage qui tire langue yeux plisses degoutant gout horrible|squinting face tongue closed eye eyes gross
🤑|argent yeux bouche dollars emoticone|money mouth face paid
🤗|visage qui fait calin gentil mains emoticone|smiling face open hands hug hugging
🤭|visage main bouche malin oops oups rigole secret surprise|face hand over mouth giggle giggling oops
🤫|visage doigt bouche chut pas bruit silence tete qui|shushing face quiet shh shush
🤔|visage pleine reflexion hum mediter penser reflechir emoticone|thinking face chin consider hmm ponder pondering
🤐|visage bouche fermeture eclair cousue motus se taire secret|zipper mouth face keep quiet secret shut
🤨|visage sourcils releves euh hein incredule mefiant pas vrai|face raised eyebrow disapproval disbelief distrust emoji
😐|visage neutre gene ni chaud froid pas drole peu|neutral face awkward blank deadpan expressionless fine
😑|visage sans expression inexpressif mecontent neutre peu importe emoticone|expressionless face awkward dead fine inexpressive jealous
😶|visage sans bouche muet ne rien dire neutre commentaires|face without mouth awkward blank expressionless mouthless
😏|visage sourire malin arrogant charmeur ricaner ruse suffisant suspicieux|smirking face boss dapper flirt homie kidding
😒|visage blase bizarre fache jaloux pas content peu importe|unamused face bored fine jealous jel jelly
🙄|visage roulant yeux agace excede incredulite roulement qui leve|face rolling eyes eyeroll shade ugh whatever
😬|visage grimacant dents grimace gene rien sourire emoticone|grimacing face awk awkward dentist grimace grinning
🤥|visage menteur mensonge pinocchio dont nez allonge emoticone|lying face liar lie pinocchio
😌|visage soulage calme soulagement serenite zen emoticone|relieved face calm peace relief zen
😔|visage pensif abattu decu horrible mort perdu triste emoticone|pensive face awful bored dejected died disappointed
😪|visage endormi fatigue larme pleurer sommeil triste emoticone|sleepy face crying good night sad sleep
🤤|visage qui bave baver delicieux mmh emoticone|drooling face
😴|visage somnolent bonne nuit coucher dormir endormi fatigue sieste|sleeping face bed bedtime good goodnight nap
😷|visage masque bacteries dentiste docteur germes malade chirurgical medecin|face medical mask cold dentist dermatologist doctor
🤒|visage thermometre indispose malade|face thermometer ill sick
🤕|visage bandage autour tete aie blessure bobo pansement emoticone|face head bandage hurt injury ouch
🤢|visage nauseeux degoutant malade nausee vert qui vomir ec|nauseated face gross nasty sick vomit
🤮|visage qui vomit gerbe gerber malade tete vomi vomissure|face vomiting barf ew gross puke sick
🤧|visage qui eternue atchoum fievre grippe malade mouchoir rhume|sneezing face fever flu gesundheit sick sneeze
🥵|visage rouge chaud chaleur coup fievre sue suer toute|hot face dying feverish heat panting red
🥶|visage bleu froid gel gelure gele glacial glace glacon|cold face blue faced freezing frostbite icicles
🥴|visage emeche bouche ondulee bourre bourree vapes hebete pas|woozy face dizzy drunk eyes intoxicated mouth
😵|visage etourdi fatigue malade mort tournis emoticone|face crossed out eyes dead dizzy feels
🤯|tete qui explose choc choque surpris surprise choquee|exploding head blown explode mind mindblown no
🤠|visage chapeau cowboy|cowboy hat face cowgirl
🥳|visage festif anniversaire chapeau pointu celebration fete heureux hourra|partying face bday birthday celebrate celebration excited
🥸|visage deguise deguisement espion faux nez grimer incognito lunettes|disguised face disguise eyebrow glasses incognito moustache
😎|visage lunettes soleil cool pose tranquille|smiling face sunglasses awesome beach bright bro
🤓|visage geek doue fute idiot intelligent lunettes personne premier|nerd face brainy clever expert geek gifted
🧐|visage monocle classe collet monte fortune riche tete vieux|face monocle classy fancy rich stuffy wealthy
😕|visage confus desole ennuye je ne sais pas triste|confused face befuddled confusing dunno frown hm
😟|visage inquiet anxieux preoccupe stresse surpris triste emoticone|worried face anxious butterflies nerves nervous sad
🙁|visage legerement mecontent triste emoticone|slightly frowning face frown sad
☹️|visage mecontent malheureux triste emoticone|frowning face frown sad
😮|visage bouche ouverte bee choque incroyable omd oubli surpris|face open mouth believe forgot omg shocked
😯|visage ebahi incroyable omd sans voix stupeur stupefait surpris|hushed face epic omg stunned surprised whoa
😲|visage stupefait choc choque impossible incroyable omd emoticone etonne|astonished face cost no omg shocked totally
😳|visage qui rougit chaud comment gene impressionne incroyable incredule|flushed face amazed awkward crazy dazed dead
🥺|visage implorant embarrasse excuse gros yeux pardon pitie supplication|pleading face begging big eyes mercy not
😦|visage mecontent bouche ouverte decu effraye peur pris depourvu|frowning face open mouth caught frown guard
😧|visage angoisse comment hein mecontent oubli peur quoi stresse|anguished face forgot scared scary stressed surprise
😨|visage effraye anxieux apeure bleme inquiet peur terrifie emoticone|fearful face afraid anxious blame fear scared
😰|visage anxieux goutte sueur aah bleu bouche bee effraye|anxious face sweat blue cold eek mouth
😥|visage triste mais soulage decu ouf pfiou sueur emoticone|sad but relieved face anxious call close
😢|visage qui pleure horrible larme larmes malheureux pleurer triste|crying face awful cry feels miss sad
😭|visage qui pleure chaudes larmes larme malheureux pleurer pleurs|loudly crying face bawling cry sad sob
😱|visage qui hurle peur munch choque cri effraye omd|face screaming fear epic fearful munch scared
😖|visage deconcerte confus frustre fache irrite triste yeux fermes|confounded face annoyed confused cringe distraught feels
😣|visage perseverant concentre mal tete migraine emoticone|persevering face concentrate concentration focus headache persevere
😞|visage decu abattu affreux decourage malheureux tort triste emoticone|disappointed face awful blame dejected fail losing
😓|visage demoralise goutte sueur froide mal tete migraine mince|downcast face sweat close cold feels headache
😩|visage epuise faim fatigue mecontent non pleurer sommeil triste|weary face crying fail feels hungry mad
😫|visage fatigue contrarie mecontent triste emoticone|tired face cost feels nap sad sneeze
🥱|visage baillant baille bailler dormir ennui fatigant fatigue sieste|yawning face bedtime bored goodnight nap night
😤|visage fumee sortant narines colere fache mecontent triomphe victoire|face steam from nose anger angry feels
😡|visage boudeur colere exaspere furieux fache mecontent rageur rouge|enraged face anger angry feels mad maddening
😠|visage colere exaspere frustre fache mecontent rageur sourcils fronces|angry face anger blame feels frustrated mad
🤬|visage symboles bouche censure colere gros mots insulter insultes|face symbols mouth censor cursing cussing mad
😈|visage souriant cornes fantastique fache sourire emoticone|smiling face horns demon devil evil fairy
👿|visage colere cornes diable diablotin demon fantastique malicieux mauvais|angry face horns demon devil evil fairy
💀|crane corps dead fantastique je suis mort squelette tete|skull body dead death face fairy fairytale
☠️|tete mort crane os|skull crossbones bone dead death face monster
💩|tas crotte bd bande dessinee caca dessin excrement odeur|pile poo bs comic doo dung face
🤡|visage clown maquillage emoticone|clown face
👹|ogre creature effrayant fantastique japonais masque monstre|ogre creature devil face fairy fairytale fantasy
👺|monstre japonais colere creature fantastique farfadet masque mechant|goblin angry creature face fairy fairytale fantasy
👻|fantome halloween blague bouh creature effrayant fantastique hanter monstre|ghost boo creature excited face fairy fairytale
👽|alien creature espace extraterrestre monstre ovni science fiction visage|alien creature extraterrestrial face fairy fairytale fantasy
👾|monstre espace alien creature envahisseur extraterrestre fantastique jeu video|alien monster creature extraterrestrial face fairy fairytale
🤖|robot androide automate machine monstre visage|robot face monster
😺|chat qui sourit animal bouche ouverte sourire visage|grinning cat animal face mouth open smile
😸|chat qui sourit yeux rieurs animal grand sourire visage|grinning cat smiling eyes animal eye face
😹|chat qui pleure joie animal rit larmes lol mdr|cat tears joy animal face laugh laughing
😻|chat souriant yeux urs amour amoureux coeurs ur sourire|smiling cat heart eyes animal eye face
😼|chat sourire coin animal ironique narquois tete visage|cat wry smile animal face ironic
😽|chat qui fait bisou animal baiser bise embrasse yeux|kissing cat animal closed eye eyes face
🙀|chat fatigue animal inquiet oh surpris tete bouche ouverte|weary cat animal face oh surprised
😿|chat qui pleure animal larme pleurer triste tete visage|crying cat animal cry face sad tear
😾|chat qui boude animal bouder colere desaccord ennui tete|pouting cat animal face
🙈|singe ne rien voir animal cache effraye embarras geste|see no evil monkey embarrassed face forbidden
🙉|singe ne rien entendre animal geste interdit pas non|hear no evil monkey animal ears face
🙊|singe ne rien dire animal bouche cousue chut geste|speak no evil monkey animal face forbidden
💌|lettre amour saint valentin ur|love letter heart mail romance valentine
💘|ur fleche cupidon amour coeur transperce sentiment|heart arrow 143 adorbs cupid date emotion
💝|ur ruban saint valentin amour anniversaire sentiment|heart ribbon 143 anniversary emotion ily kisses
💖|ur etincelant amour sentiment etincelles|sparkling heart 143 emotion excited good ily
💗|ur grandissant amour battant qui bat pulsations sentiment|growing heart 143 emotion excited heartpulse ily
💓|ur battant amour cardio qui bat pulsations sentiment|beating heart 143 cardio emotion heartbeat ily
💞|urs qui tournent amour anniversaire deux sentiment tourbillon|revolving hearts 143 adorbs anniversary emotion heart
💕|deux urs amour anniversaire roses petits rendez vous sentiment|two hearts 143 anniversary date dating emotion
💟|decoration ur amour blanc decore violet sentiment|heart decoration 143 emotion hearth purple white
❣️|ur point exclamation amour ponctuation|heart exclamation bang heavy mark punctuation
💔|ur brise amour malheureux sentiment separe triste|broken heart break crushed emotion heartbroken lonely
❤️|ur rouge amour sentiment|red heart emotion love
🧡|ur orange coeur|orange heart 143
💛|ur jaune amour sentiment|yellow heart 143 cardiac emotion ily love
💚|ur vert amour sentiment|green heart 143 emotion ily love romantic
💙|ur bleu amour sentiment|blue heart 143 emotion ily love romance
💜|ur violet amour sentiment|purple heart 143 bestest emotion ily love
🤎|ur marron brun|brown heart 143
🖤|ur noir|black heart evil wicked
🤍|ur blanc|white heart 143
💋|trace rouge levres baiser bise bisou bouche embrasser rendez|kiss mark dating emotion heart kissing lips
💯|cent points 100 score|hundred points 100 true agree clearly definitely
💢|symbole colere bd bande dessinee dessin furieux|anger symbol angry comic mad upset
💥|explosion bd bande dessinee bombe boum collision detonation etincelles|collision bomb boom collide comic explode
💫|etourdissement bd bande dessinee tournis voir etoiles etincelles etoile|dizzy comic shining shooting star stars
💦|gouttes sueur bd bande dessinee eau effort entrainement eclabousser|sweat droplets comic drip droplet drops splashing
💨|decamper bd bande dessinee deguerpir detaler filer fumee nuage|dashing away cloud comic dash fart fast
🕳️|trou|hole
💬|bulle parole bd sms bande dessinee dialogue message ecrire|speech balloon bubble comic dialog message sms
👁️‍🗨️|il bulle bd bande dessinee temoin voir|eye speech bubble balloon witness
🗨️|bulle parole gauche dialogue|left speech bubble balloon dialog
🗯️|bulle colere droite bd bande dessinee crier hurler|right anger bubble angry balloon mad
💭|bulle pensee bd bande dessinee idee imaginer inventer invention|thought balloon bubble cartoon cloud comic daydream
💤|endormi bd bande dessinee bonne nuit dormir fatigue ronfler|zzz comic good goodnight night sleep sleeping`,
  ],
  [
    "Personnes",
    `👋|signe main revoir bonjour bye coucou hello il quelqu|waving hand bye cya g2g greetings gtg
🤚|dos main levee|raised back hand backhand
🖐️|main levee doigts ecartes paume stop|hand fingers splayed finger raised stop
✋|main levee feuille paume stop tope|raised hand five high stop
🖖|salut vulcain spock star trek doigts main|vulcan salute finger hand hands
👌|ok compris accord geste main nickel parfait super tout|ok hand awesome bet dope fleek fosho
🤌|bout doigts joints agacement argumentation geste interrogation main parler|pinched fingers gesture hand hold huh interrogation
🤏|pouce index rapproches petit petite quantite somme peu deux|pinching hand amount bit fingers little small
✌️|victoire ciseaux doigts main paix amour peace love|victory hand peace
🤞|doigts croises bonne chance main|crossed fingers cross finger hand luck
🤟|signe je aime ily amour geste pour main trois|love you gesture ily fingers hand three
🤘|cornes doigts diable main rock roll yeah|sign horns finger hand rock
🤙|signe appel telephonique doigts main telephone|call me hand shaka hang loose
👈|main index pointant gauche doigt pointe vers|backhand index pointing left finger hand point
👉|main index pointant droite doigt pointe vers|backhand index pointing right finger hand point
👆|main index pointant vers haut doigt montrer|backhand index pointing up finger hand point
🖕|doigt honneur main majeur|middle finger hand
👇|main index pointant vers bas doigt montrer|backhand index pointing down finger hand point
☝️|index pointant vers haut doigt pointe main moi|index pointing up finger hand point this
👍|pouce vers haut ok bien compris accord genial oui|thumbs up good hand like thumb yes
👎|pouce vers bas main mauvais non nul baisse|thumbs down bad dislike good hand no
✊|poing leve main pierre serre solidarite|raised fist clenched hand punch solidarity
👊|poing face absolument battre boum correct coup accord main|oncoming fist absolutely agree boom bro bruh
🤛|poing gauche fistbump main|left facing fist leftwards
🤜|poing droite main|right facing fist rightwards
👏|applaudissements bien joue bon travail bravo formidable felicitations geste|clapping hands applause approval awesome clap congrats
🙌|mains levees air geste hourra youpi|raising hands celebration gesture hand hooray praise
👐|mains ouvertes main ecartees ouvert|open hands hand hug jazz swerve
🤲|paume contre doigts vers haut esperer mains paumes ensemble|palms up together cupped dua hands pray
🤝|poignee main accord mains marche conclu presentation rencontre serrer|handshake agreement deal hand meeting shake
🙏|mains priere demander felicitations contre autre merci prier salut|folded hands appreciate ask beg blessed bow
✍️|main qui ecrit ecrire|writing hand write
💅|vernis ongles cosmetiques manucure maquillage peu importe ennuyer|nail polish bored care cosmetics done makeup
🤳|selfie appareil photo telephone|selfie camera phone
💪|biceps contracte bd bande dessinee bodybuilding corps culturisme entrainement|flexed biceps arm beast bench bodybuilder bro
🦾|bras mecanique accessibilite robot handicap prothese|mechanical arm accessibility prosthetic
🦿|jambe mecanique accessibilite handicap artificielle robot prothese|mechanical leg accessibility prosthetic
🦵|jambe coup pied cuisse genou flechi genoux membre|leg bent foot kick knee limb
🦶|pied cheville coup pas lourd|foot ankle feet kick stomp
👂|oreille corps entendre ouie son ecouter|ear body ears hear hearing listen listening
🦻|oreille appareillee accessibilite handicap malentendant prothese auditive sonotone sourd|ear hearing aid accessibility hard
👃|nez corps narines odeur sentir|nose body noses nosey odor smell smells
🧠|cerveau intelligent intelligente|brain intelligent smart
🫀|ur anatomie battement coeur battements cardiologie organe pouls pulsation|anatomical heart beat cardiology heartbeat organ pulse
🫁|poumons anatomie expiration inspiration organe respiration respirer souffle|lungs breath breathe exhalation inhalation lung organ
🦷|dent carie dentiste email diamant|tooth dentist pearly teeth white
🦴|os chien halloween squelette|bone bones dog skeleton wishbone
👀|yeux chercher corps coup il regarder visage voir|eyes body eye face googly look looking
👁️|il corps|eye body one
👅|langue corps lecher|tongue body lick slurp
👄|bouche baiser beaute bise bisou corps embrasser levres rouge|mouth beauty body kiss kissing lips lipstick
👶|bebe enceinte enfant nouveau ne petit emoticone|baby babies children goo infant newborn pregnant
🧒|enfant genre neutre jeune non|child bright eyed grandchild kid young younger
👦|garcon enfant jeune personne emoticone|boy bright eyed child grandson kid son
👧|fille couettes enfant grands yeux jeune nattes personne petite|girl virgo bright eyed child daughter granddaughter
🧑|adulte genre neutre non|person adult
👱|personne blonde blond cheveux garcon homme humain tete visage|person blond hair haired human
👨|homme ami garcon personne petit pote|man adult bro
🧔|personne barbue barbe barbu|person beard bearded whiskers
👨‍🦰|homme cheveux roux ami garcon personne petit pote|man red hair adult bro
👨‍🦱|homme cheveux boucles ami garcon personne petit pote|man curly hair adult bro
👨‍🦳|homme cheveux blancs ami garcon personne petit pote|man white hair adult bro
👨‍🦲|homme chauve ami garcon personne petit pote|man bald adult bro
👩|femme blonde coupe cheveux personne|woman adult lady
👩‍🦰|femme cheveux roux blonde coupe personne|woman red hair adult lady
🧑‍🦰|adulte cheveux roux genre neutre non|person red hair adult
👩‍🦱|femme cheveux boucles blonde coupe personne|woman curly hair adult lady
🧑‍🦱|adulte cheveux boucles genre neutre non|person curly hair adult
👩‍🦳|femme cheveux blancs blonde coupe personne|woman white hair adult lady
🧑‍🦳|adulte cheveux blancs genre neutre non|person white hair adult
👩‍🦲|femme chauve blonde coupe cheveux personne|woman bald adult lady
🧑‍🦲|adulte chauve genre neutre non|person bald adult
👱‍♀️|femme blonde cheveux personne|woman blond hair haired blonde
👱‍♂️|homme blond cheveux|man blond hair haired
🧓|personne agee adulte genre neutre non age|older person adult elderly grandparent old wise
👴|homme age chauve grand pere papi personne agee sage|old man adult bald elderly gramps grandfather
👵|femme agee blonde dame grand mere mamie personne sage|old woman adult elderly grandma grandmother granny
🙍|personne froncant sourcils contrariee decue embetee femme froncer geste|person frowning annoyed disappointed disgruntled disturbed frown
🙍‍♂️|homme froncant sourcils froncement geste mecontent renfrogne|man frowning annoyed disappointed disgruntled disturbed frown
🙍‍♀️|femme froncant sourcils froncement geste|woman frowning annoyed disappointed disgruntled disturbed frown
🙎|personne qui boude bouder decue expression faire tete femme|person pouting disappointed downtrodden frown grimace scowl
🙎‍♂️|homme qui boude bouder faire moue geste|man pouting disappointed downtrodden frown grimace scowl
🙎‍♀️|femme qui boude geste|woman pouting disappointed downtrodden frown grimace scowl
🙅|personne faisant geste interdiction aucune chance bloquer femme impossible|person gesturing no forbidden gesture hand not
🙅‍♂️|homme faisant geste interdiction interdit main non|man gesturing no forbidden gesture hand not
🙅‍♀️|femme faisant geste interdiction interdit main|woman gesturing no forbidden gesture hand not
🙆|personne faisant geste acceptation ok danser accord exercice femme|person gesturing ok exercise gesture hand omg
🙆‍♂️|homme faisant geste acceptation accord main ok|man gesturing ok exercise gesture hand omg
🙆‍♀️|femme faisant geste acceptation accord main ok|woman gesturing ok exercise gesture hand omg
💁|personne paume vers haut aide diva femme information insouciante|person tipping hand fetch flick flip gossip
💁‍♂️|homme paume vers haut aide apporter diva informations insolent|man tipping hand fetch flick flip gossip
💁‍♀️|femme paume vers haut|woman tipping hand fetch flick flip gossip
🙋|personne qui leve main compte moi content femme geste|person raising hand gesture here know me
🙋‍♂️|homme qui leve main geste je sais levee moi|man raising hand gesture here know me
🙋‍♀️|femme qui leve main geste levee|woman raising hand gesture here know me
🧏|personne sourde accessibilite entendre malentendant oreille sourd surdite|deaf person accessibility ear gesture hear
🧏‍♂️|homme sourd accessibilite entendre malentendant oreille|deaf man accessibility ear gesture hear
🧏‍♀️|femme sourde accessibilite entendre malentendant oreille sourd|deaf woman accessibility ear gesture hear
🙇|personne qui incline ok confus desole excuses geste gronder|person bowing apology ask beg bow favor
🙇‍♂️|homme qui incline desole geste|man bowing apology ask beg bow favor
🙇‍♀️|femme qui incline desolee excuses se prosterne geste inclinee|woman bowing apology ask beg bow favor
🤦|personne paume visage drame exasperation femme geste incroyable incredulite|person facepalming again bewilder disbelief exasperation facepalm
🤦‍♂️|homme paume visage encore exasperation incroyable incredulite main oh|man facepalming again bewilder disbelief exasperation facepalm
🤦‍♀️|femme paume visage encore exasperation incroyable incredulite crois pas|woman facepalming again bewilder disbelief exasperation facepalm
🤷|personne qui hausse epaules aucune idee est comme ca|person shrugging doubt dunno guess idk ignorance
🤷‍♂️|homme qui hausse epaules aucune idee doute haussement ignorance|man shrugging doubt dunno guess idk ignorance
🤷‍♀️|femme qui hausse epaules aucune idee doute haussement ignorance|woman shrugging doubt dunno guess idk ignorance
🧑‍⚕️|professionnel sante tous genres docteur infirmier medecin therapeute|health worker doctor healthcare nurse therapist
👨‍⚕️|professionnel sante docteur homme profession medicale infirmier medecin metier|man health worker doctor healthcare nurse therapist
👩‍⚕️|professionnelle sante docteur docteure femme profession medicale infirmiere medecin|woman health worker doctor healthcare nurse therapist
🧑‍🎓|etudiant tous genres diplome etudiante|student graduate
👨‍🎓|etudiant diplome homme|man student graduate
👩‍🎓|etudiante diplomee femme|woman student graduate
🧑‍🏫|personnel enseignant enseignante formateur formatrice professeur|teacher instructor lecturer professor
👨‍🏫|enseignant homme instituteur instructeur metier professeur|man teacher instructor lecturer professor
👩‍🏫|enseignante femme institutrice instructrice professeure|woman teacher instructor lecturer professor
🧑‍⚖️|juge balance|judge justice law scales
👨‍⚖️|juge homme balance justice metier|man judge justice law scales
👩‍⚖️|juge femme balance justice metier|woman judge justice law scales
🧑‍🌾|fermier tous genres fermiere jardinier jardiniere|farmer gardener rancher
👨‍🌾|fermier agriculteur homme jardinier metier|man farmer gardener rancher
👩‍🌾|fermiere agricultrice femme jardiniere metier|woman farmer gardener rancher
🧑‍🍳|cuisinier tous genres chef cuisiniere|cook chef
👨‍🍳|cuisinier chef homme metier|man cook chef
👩‍🍳|cuisiniere chef femme metier|woman cook chef
🧑‍🔧|mecanicien tous genres artisan mecanicienne plombier electricien electricienne|mechanic electrician plumber tradesperson
👨‍🔧|mecanicien homme mecanique metier ouvrier plombier electricien|man mechanic electrician plumber tradesperson
👩‍🔧|mecanicienne femme mecanique metier ouvriere plombier electricienne|woman mechanic electrician plumber tradesperson
🧑‍🏭|ouvrier tous genres assemblage industrie ouvriere usine|factory worker assembly industrial
👨‍🏭|ouvrier assemblage homme industrie montage metier usine|man factory worker assembly industrial
👩‍🏭|ouvriere assemblage femme industrie montage metier usine|woman factory worker assembly industrial
🧑‍💼|employe bureau tous genres affaires architecte employee|office worker architect business manager white collar
👨‍💼|employe bureau affaires architecte cadre directeur homme metier|man office worker architect business manager white
👩‍💼|employee bureau affaires architecte cadre directrice femme metier|woman office worker architect business manager white
🧑‍🔬|scientifique chimiste|scientist biologist chemist engineer mathematician physicist
👨‍🔬|scientifique homme biologiste chimiste ingenieur mathematicien metier physicien|man scientist biologist chemist engineer mathematician physicist
👩‍🔬|scientifique femme biologiste chimiste ingenieure mathematicienne metier physicienne|woman scientist biologist chemist engineer mathematician physicist
🧑‍💻|informaticien tous genres developpeur developpeuse informaticienne logiciels technologie|technologist coder computer developer inventor software
👨‍💻|informaticien codeur developpeur homme inventeur logiciels metier technologie|man technologist coder computer developer inventor software
👩‍💻|informaticienne codeuse developpeuse femme inventrice logiciels metier technologie|woman technologist coder computer developer inventor software
🧑‍🎤|chanteur tous genres artiste chanteuse rock star|singer actor entertainer rock rockstar star
👨‍🎤|chanteur acteur artiste homme metier rock rockeur star|man singer actor entertainer rock rockstar star
👩‍🎤|chanteuse actrice artiste femme metier rock rockeuse star|woman singer actor entertainer rock rockstar star
🧑‍🎨|artiste palette|artist palette
👨‍🎨|artiste homme metier palette peintre|man artist palette
👩‍🎨|artiste femme metier palette peintre|woman artist palette
🧑‍✈️|pilote avion|pilot plane
👨‍✈️|pilote homme avion metier|man pilot plane
👩‍✈️|pilote femme avion metier|woman pilot plane
🧑‍🚀|astronaute fusee|astronaut rocket space
👨‍🚀|astronaute homme casque cosmonaute espace fusee metier spationaute|man astronaut rocket space
👩‍🚀|astronaute femme casque cosmonaute espace fusee metier spationaute|woman astronaut rocket space
🧑‍🚒|pompier camion pompiers|firefighter fire firetruck
👨‍🚒|pompier homme camion pompiers casque metier|man firefighter fire firetruck
👩‍🚒|pompier femme camion pompiers casque metier|woman firefighter fire firetruck
👮|officier police autorite flic homme loi metier personne policier|police officer apprehend arrest citation cop law
👮‍♂️|policier flic homme officier police|man police officer apprehend arrest citation cop
👮‍♀️|policiere autorite femme flic loi metier officier personne police|woman police officer apprehend arrest citation cop
🕵️|detective enqueteur espion homme|detective sleuth spy
🕵️‍♂️|detective homme enqueteur espion|man detective sleuth spy
🕵️‍♀️|detective femme enqueteuse enquetrice espionne|woman detective sleuth spy
💂|garde buckingham palace londres casque homme|guard buckingham helmet london palace
💂‍♂️|garde homme|man guard buckingham helmet london palace
💂‍♀️|garde femme buckingham palace londres casque metier|woman guard buckingham helmet london palace
🥷|ninja assassin combat furtif guerrier masque personne sabre secret|ninja assassin fight fighter hidden person secret
👷|personnel batiment btp casque chantier construction homme metier ouvrier|construction worker build fix hardhat hat man
👷‍♂️|ouvrier batiment homme|man construction worker build fix hardhat hat
👷‍♀️|ouvriere batiment casque chantier femme metier ouvrier|woman construction worker build fix hardhat hat
🤴|prince couronne royal royaute|prince crown fairy fairytale fantasy king royal
👸|princesse conte fees couronne fantastique personne reine|princess crown fairy fairytale fantasy queen royal
👳|personne turban homme oriental visage|person wearing turban
👳‍♂️|homme turban|man wearing turban
👳‍♀️|femme turban|woman wearing turban
👲|homme casquette chinoise mao chapeau|person skullcap chinese cap gua guapi hat
🧕|femme foulard bandana voile hijab mantilla tichel|woman headscarf bandana head hijab kerchief mantilla
🤵|personne smoking homme marie mariee elegant|person tuxedo formal wedding
🤵‍♂️|homme smoking|man tuxedo formal groom wedding
🤵‍♀️|femme smoking|woman tuxedo formal wedding
👰|personne mariee voile mariage|person veil wedding
👰‍♂️|homme voile|man veil wedding
👰‍♀️|femme voile|woman veil bride wedding
🤰|femme enceinte|pregnant woman
🤱|allaitement bebe maman nourrice nourrir sein soins|breast feeding baby mom mother nursing woman
👩‍🍼|femme allaitant bebe allaitement biberon maman mere nounou nouveau|woman feeding baby feed mom mother nanny
👨‍🍼|homme allaitant bebe allaitement biberon nouveau ne papa personne|man feeding baby dad father feed nanny
🧑‍🍼|personne allaitant bebe allaitement biberon homme maman mere nounou|person feeding baby feed nanny newborn nursing
👼|bebe ange ailes aureole fantastique visage eglise emoticone|baby angel church face fairy fairytale fantasy
🎅|pere noel santa claus bonnet fetes magie tradition|santa claus christmas celebration fairy fantasy father
🤶|mere noel santa bonnet fetes|mrs claus christmas celebration fairy fantasy holiday
🧑‍🎄|santa noel papa pere saint nicolas joyeux personne|mx claus christmas celebration fairy fantasy holiday
🦸|super heros bien cape force heroine personnage sauver monde|superhero good hero superpower
🦸‍♂️|super heros homme bien pouvoir|man superhero good hero superpower
🦸‍♀️|super heroine bien femme heros pouvoir|woman superhero good hero heroine superpower
🦹|super vilain cape criminel diabolique deguisement mal mauvais mechant|supervillain bad criminal evil superpower villain
🦹‍♂️|super vilain homme criminel mal mechant pouvoir|man supervillain bad criminal evil superpower villain
🦹‍♀️|super vilain femme criminelle mal mechante pouvoir|woman supervillain bad criminal evil superpower villain
🧙|mage chapeau enchantement ensorceleur envoutement jeu role magicien personnage|mage fantasy magic play sorcerer sorceress sorcery
🧙‍♂️|mage homme magicien sorcier|man mage fantasy magic play sorcerer sorceress
🧙‍♀️|mage femme ensorceleuse sorciere|woman mage fantasy magic play sorcerer sorceress
🧚|personnage feerique fee clochette oberon puck titania ailes deguisement|fairy fairytale fantasy myth person pixie tale
🧚‍♂️|feetaud oberon puck|man fairy oberon puck fairytale fantasy myth
🧚‍♀️|fee titania|woman fairy titania fairytale fantasy myth person
🧛|vampire dracula canines cape conte dents deguisement halloween mort|vampire dracula blood fangs halloween scary supernatural
🧛‍♂️|vampire homme dracula mort vivant|man vampire blood fangs halloween scary supernatural
🧛‍♀️|vampire femme morte vivante|woman vampire blood fangs halloween scary supernatural
🧜|creature aquatique ariel folklore mer ocean personnage petite sirene|merperson creature fairytale folklore ocean sea siren
🧜‍♂️|triton|merman neptune poseidon triton creature fairytale folklore
🧜‍♀️|sirene|mermaid creature fairytale folklore merwoman ocean sea
🧝|elfe conte elf seigneur anneaux legolas magique oreilles personnage|elf elves enchantment fantasy folklore magic magical
🧝‍♂️|elfe homme magique|man elf elves enchantment fantasy folklore magic
🧝‍♀️|elfe femme magique|woman elf elves enchantment fantasy folklore magic
🧞|genie aladin djinn homme lampe magique magie personnage souhait|genie djinn fantasy jinn lamp myth rub
🧞‍♂️|genie homme djinn|man genie djinn fantasy jinn lamp myth
🧞‍♀️|genie femme djinn|woman genie djinn fantasy jinn lamp myth
🧟|zombie effrayant flippant halloween horreur mort vivant personnage peur|zombie apocalypse dead halloween horror scary undead
🧟‍♂️|zombie homme mort vivant|man zombie apocalypse dead halloween horror scary
🧟‍♀️|zombie femme morte vivante|woman zombie apocalypse dead halloween horror scary
💆|personne qui se fait masser detente femme fermer yeux|person getting massage face headache relax relaxing
💆‍♂️|homme qui se fait masser apaiser visage mal tete|man getting massage face headache relax relaxing
💆‍♀️|femme qui se fait masser massage visage|woman getting massage face headache relax relaxing
💇|personne qui se fait couper cheveux barbier beaute ciseaux|person getting haircut barber beauty chop cosmetology
💇‍♂️|homme qui se fait couper cheveux coiffeur coiffure coupe|man getting haircut barber beauty chop cosmetology
💇‍♀️|femme qui se fait couper cheveux coiffure|woman getting haircut barber beauty chop cosmetology
🚶|personne qui marche balade route flaner homme marcher nonchalant|person walking amble gait hike man pace
🚶‍♂️|homme qui marche pieton|man walking amble gait hike pace pedestrian
🚶‍♀️|femme qui marche marcher pietonne randonneuse|woman walking amble gait hike man pace
🧍|personne debout|person standing stand
🧍‍♂️|homme debout|man standing stand
🧍‍♀️|femme debout|woman standing stand
🧎|personne genoux priere religion|person kneeling kneel knees
🧎‍♂️|homme genoux|man kneeling kneel knees
🧎‍♀️|femme genoux|woman kneeling kneel knees
🧑‍🦯|personne canne blanche accessibilite aveugle|person white cane accessibility blind probing
👨‍🦯|homme canne blanche accessibilite aveugle deficient visuel handicap malvoyant|man white cane accessibility blind probing
👩‍🦯|femme canne blanche accessibilite aveugle deficiente visuelle handicap malvoyante|woman white cane accessibility blind probing
🧑‍🦼|personne fauteuil motorise accessibilite roulant|person motorized wheelchair accessibility
👨‍🦼|homme fauteuil motorise accessibilite roulant handicap|man motorized wheelchair accessibility
👩‍🦼|femme fauteuil motorise accessibilite roulant handicap|woman motorized wheelchair accessibility
🧑‍🦽|personne fauteuil roulant manuel accessibilite|person manual wheelchair accessibility
👨‍🦽|homme fauteuil roulant manuel accessibilite handicap|man manual wheelchair accessibility
👩‍🦽|femme fauteuil roulant manuel accessibilite handicap|woman manual wheelchair accessibility
🏃|personne qui court arriver coureur courir course pied homme|person running fast hurry marathon move quick
🏃‍♂️|homme qui court course pied jogging marathon|man running fast hurry marathon move quick
🏃‍♀️|femme qui court course pied joggeuse jogging marathon running|woman running fast hurry marathon move quick
💃|danseuse danse femme qui flamenco fete rythme salsa sortir|woman dancing dance dancer elegant festive flair
🕺|danseur danse femme flamenco fete homme qui rythme salsa|man dancing dance dancer elegant festive flair
🕴️|homme affaires levitation costume|person suit levitating business
👯|personnes oreilles lapin amies bunny danseuse double deguisement femme|people bunny ears bestie bff counterpart dancer
👯‍♂️|hommes oreilles lapin amis danseur faire fete homme|men bunny ears bestie bff counterpart dancer
👯‍♀️|femmes oreilles lapin danseuse femme fete|women bunny ears bestie bff counterpart dancer
🧖|personne hammam bien etre chaud detente sauna relaxation spa|person steamy room day luxurious pamper relax
🧖‍♂️|homme hammam sauna|man steamy room day luxurious pamper relax
🧖‍♀️|femme hammam sauna|woman steamy room day luxurious pamper relax
🧗|personne qui grimpe alpiniste escalader grimper grimpeur montagne escalade|person climbing climb climber mountain rock scale
🧗‍♂️|homme qui grimpe alpiniste grimpeur|man climbing climb climber mountain rock scale
🧗‍♀️|femme qui grimpe alpiniste grimpeuse|woman climbing climb climber mountain rock scale
🤺|escrimeur escrime escrimeuse personne sport epee|person fencing fencer sword
🏇|course hippique cheval chevaux jockey sport|horse racing jockey racehorse riding sport
⛷️|skieur neige ski sport|skier ski snow
🏂|snowboardeur homme neige ski snowboard sport|snowboarder ski snow snowboard sport
🏌️|joueur golf balle golfeur green homme personne pga pitch|person golfing ball birdie caddy driving golf
🏌️‍♂️|golfeur golf homme|man golfing ball birdie caddy driving golf
🏌️‍♀️|golfeuse femme golf practice sport|woman golfing ball birdie caddy driving golf
🏄|personne faisant surf glisse homme mer ocean plage planche|person surfing beach ocean sport surf surfer
🏄‍♂️|surfeur homme surf|man surfing beach ocean sport surf surfer
🏄‍♀️|surfeuse femme mer ocean plage sport surf vagues|woman surfing beach ocean person sport surf
🚣|personne ramant barque bateau lac naviguer peche ramer rameur|person rowing boat canoe cruise fishing lake
🚣‍♂️|rameur barque bateau homme|man rowing boat canoe cruise fishing lake
🚣‍♀️|rameuse barque bateau femme lac navigation plaisance peche ramer|woman rowing boat canoe cruise fishing lake
🏊|personne nageant crawl eau exercice homme nage nageur natation|person swimming freestyle sport swim swimmer triathlon
🏊‍♂️|nageur homme nage|man swimming freestyle sport swim swimmer triathlon
🏊‍♀️|nageuse femme nage natation sport|woman swimming freestyle man sport swim swimmer
⛹️|personne ballon athletique basket ball basketteur dribble joueur match|person bouncing ball athletic basketball championship dribble
⛹️‍♂️|homme ballon|man bouncing ball athletic basketball championship dribble
⛹️‍♀️|femme ballon basket ball basketteuse sport|woman bouncing ball athletic basketball championship dribble
🏋️|halterophile bodybuilding entrainement force halterophilie homme lever poids muscles|person lifting weights barbell bodybuilder deadlift lifter
🏋️‍♂️|homme halterophile|man lifting weights barbell bodybuilder deadlift lifter
🏋️‍♀️|femme halterophile entrainement exercice sport|woman lifting weights barbell bodybuilder deadlift lifter
🚴|cycliste course guidon homme personne pedaler rouler sport tour|person biking bicycle bicyclist bike cycle cyclist
🚴‍♂️|cycliste homme cyclisme velo|man biking bicycle bicyclist bike cycle cyclist
🚴‍♀️|cycliste femme cyclisme sport velo|woman biking bicycle bicyclist bike cycle cyclist
🚵|personne vtt coureur cyclisme grimper homme montagne sport tour|person mountain biking bicycle bicyclist bike cycle
🚵‍♂️|homme vtt cycliste velo|man mountain biking bicycle bicyclist bike cycle
🚵‍♀️|femme vtt vttiste cycliste montagne sport velo|woman mountain biking bicycle bicyclist bike cycle
🤸|personne faisant roue agilite athlete faire femme gymnaste gymnastique|person cartwheeling active cartwheel excited flip gymnastics
🤸‍♂️|homme faisant roue acrobatie content faire garcon gymnastique personne|man cartwheeling active cartwheel excited flip gymnastics
🤸‍♀️|femme faisant roue acrobatie exercice faire gymnaste gymnastique personne|woman cartwheeling active cartwheel excited flip gymnastics
🤼|personnes faisant lutte bataille lutteur lutteurs sport|people wrestling combat duel grapple ring tournament
🤼‍♂️|lutteurs athletes bataille force hommes lutte personne personnes sport|men wrestling combat duel grapple ring tournament
🤼‍♀️|lutteuses bataille combat duel femmes lutte lutteuse personne personnes|women wrestling combat duel grapple ring tournament
🤽|personne jouant water polo ballon homme qui joue piscine|person playing water polo sport swimming waterpolo
🤽‍♂️|joueur water polo ballon eau homme jeu match personne|man playing water polo sport swimming waterpolo
🤽‍♀️|joueuse water polo ballon femme nager personne piscine sport|woman playing water polo sport swimming waterpolo
🤾|personne jouant handball athlete ballon handballeur lancer sport|person playing handball athletics ball catch chuck
🤾‍♂️|handballeur handball homme sport|man playing handball athletics ball catch chuck
🤾‍♀️|handballeuse athlete attaquante ballon femme handball personne sport tir|woman playing handball athletics ball catch chuck
🤹|personne qui jongle artiste cirque gerer jongler jongleur multitache|person juggling act balance balancing handle juggle
🤹‍♂️|jongleur acrobatie artiste balles cirque homme jonglage multitache personne|man juggling act balance balancing handle juggle
🤹‍♀️|jongleuse femme jonglage multitache|woman juggling act balance balancing handle juggle
🧘|personne posture lotus detendu femme meditation assise position relax|person lotus position cross legged legs meditation
🧘‍♂️|homme posture lotus meditation position yoga|man lotus position cross legged legs meditation
🧘‍♀️|femme posture lotus meditation position yoga|woman lotus position cross legged legs meditation
🛀|personne prenant bain baignoire qui prend|person taking bath bathtub tub
🛌|personne lit auberge bonne nuit coucher dodo dormir fatigue|person bed bedtime good goodnight hotel nap
🧑‍🤝‍🧑|deux personnes se tenant main couple homosexuel gay personne|people holding hands bae bestie bff couple
👭|deux femmes se tenant main lgbt lgbtq lgbtqia amies|women holding hands bae bestie bff couple
👫|femme homme se tenant main amis amoureux couple donnant|woman man holding hands bae bestie bff
👬|deux hommes se tenant main gemeaux lgbt amis amitie|men holding hands bae bestie bff boys
💏|bisou amour anniversaire baiser couple femme homme|kiss anniversary babe bae couple date dating
👩‍❤️‍💋‍👨|bisou femme homme amour anniversaire baiser couple|kiss woman man anniversary babe bae couple
👨‍❤️‍💋‍👨|bisou homme amour anniversaire baiser couple femme|kiss man anniversary babe bae couple date
👩‍❤️‍💋‍👩|bisou femme amour anniversaire baiser couple homme|kiss woman anniversary babe bae couple date
💑|couple ur amour anniversaire femme homme rendez vous|couple heart anniversary babe bae dating kiss
👩‍❤️‍👨|couple ur femme homme amour anniversaire rendez vous|couple heart woman man anniversary babe bae
👨‍❤️‍👨|couple ur homme amour anniversaire femme rendez vous|couple heart man anniversary babe bae dating
👩‍❤️‍👩|couple ur femme amour anniversaire homme rendez vous|couple heart woman anniversary babe bae dating
👨‍👩‍👦|famille homme femme garcon enfant pere mere fils|family man woman boy child
👨‍👩‍👧|famille homme femme fille enfant pere mere fils garcon|family man woman girl child
👨‍👩‍👧‍👦|famille homme femme fille garcon enfant pere mere fils|family man woman girl boy child
👨‍👩‍👦‍👦|famille homme femme garcon enfant pere mere fils|family man woman boy child
👨‍👩‍👧‍👧|famille homme femme fille enfant pere mere fils garcon|family man woman girl child
👨‍👨‍👦|famille homme garcon enfant pere mere fils femme|family man boy child
👨‍👨‍👧|famille homme fille enfant pere mere fils femme garcon|family man girl child
👨‍👨‍👧‍👦|famille homme fille garcon enfant pere mere fils femme|family man girl boy child
👨‍👨‍👦‍👦|famille homme garcon enfant pere mere fils femme|family man boy child
👨‍👨‍👧‍👧|famille homme fille enfant pere mere fils femme garcon|family man girl child
👩‍👩‍👦|famille femme garcon enfant pere mere fils homme|family woman boy child
👩‍👩‍👧|famille femme fille enfant pere mere fils garcon homme|family woman girl child
👩‍👩‍👧‍👦|famille femme fille garcon enfant pere mere fils homme|family woman girl boy child
👩‍👩‍👦‍👦|famille femme garcon enfant pere mere fils homme|family woman boy child
👩‍👩‍👧‍👧|famille femme fille enfant pere mere fils garcon homme|family woman girl child
👨‍👦|famille homme garcon enfant pere mere fils femme|family man boy child
👨‍👦‍👦|famille homme garcon enfant pere mere fils femme|family man boy child
👨‍👧|famille homme fille enfant pere mere fils femme garcon|family man girl child
👨‍👧‍👦|famille homme fille garcon enfant pere mere fils femme|family man girl boy child
👨‍👧‍👧|famille homme fille enfant pere mere fils femme garcon|family man girl child
👩‍👦|famille femme garcon enfant pere mere fils homme|family woman boy child
👩‍👦‍👦|famille femme garcon enfant pere mere fils homme|family woman boy child
👩‍👧|famille femme fille enfant pere mere fils garcon homme|family woman girl child
👩‍👧‍👦|famille femme fille garcon enfant pere mere fils homme|family woman girl boy child
👩‍👧‍👧|famille femme fille enfant pere mere fils garcon homme|family woman girl child
🗣️|tete qui parle parler silhouette|speaking head face silhouette speak
👤|silhouette buste mystere ombre|bust silhouette mysterious shadow
👥|silhouettes bustes amis bff gens meilleur ami meilleure amie|busts silhouette bff bust everyone friend friends
🫂|etreinte accolade amitie revoir bonjour calin embrassades gratitude merci|people hugging comfort embrace farewell friendship goodbye
👪|famille enfant pere mere fils femme garcon homme|family child
👣|traces pas empreintes pied pieds nus|footprints barefoot clothing footprint omw print walk`,
  ],
  [
    "Animaux et nature",
    `🐵|tete singe georges petit curieux animal sourire visage|monkey face animal banana
🐒|singe animal primate|monkey animal banana
🦍|gorille animal primate|gorilla animal
🦧|orang outan animal primate singe|orangutan animal ape monkey
🐶|tete chien animal domestique chiot visage|dog face adorbs animal pet puppies puppy
🐕|chien aboyer animal domestique|dog animal animals dogs pet
🦮|chien guide accessibilite animal aveugle malvoyant non voyant|guide dog accessibility animal blind
🐕‍🦺|chien assistance accessibilite aide animal guide handicap|service dog accessibility animal assistance
🐩|caniche animal chien|poodle animal dog fluffy
🐺|loup animal louve tete|wolf animal face
🦊|renard animal nature tete visage|fox animal face
🦝|raton laveur animal curieux sournois|raccoon animal curious sly
🐱|tete chat animal chaton miaou minou|cat face animal kitten kitty pet
🐈|chat animal domestique chaton miaou miauler|cat animal animals cats kitten pet
🐈‍⬛|chat noir animal chaton felin halloween malchanceux matou miaou|black cat animal feline halloween meow unlucky
🦁|tete lion animal astrologie criniere fort horoscope roi rugissement|lion leo alpha animal face mane order
🐯|tete tigre animal felin predateur visage|tiger face animal big cat predator
🐅|tigre animal felin predateur tigresse zoo|tiger animal big cat predator zoo
🐆|leopard animal felin predateur zoo|leopard animal big cat predator zoo
🐴|tete cheval animal dressage ferme jument equitation|horse face animal dressage equine farm horses
🐎|cheval animal course hippique hippodrome tierce|horse animal equestrian farm racehorse racing
🦄|licorne animal licrone tete|unicorn face
🦓|zebre animal noir blanc rayure rayures zebrure|zebra animal stripe
🦌|cerf animal bois|deer animal
🦬|bison animal buffle cornes herbivore nature troupeau|bison animal buffalo herd wisent
🐮|tete vache animal lait meuh visage|cow face animal farm milk moo
🐂|uf animal astrologie ferme horoscope taureau zodiaque|ox taurus animal animals bull farm zodiac
🐃|buffle animal corne zoo|water buffalo animal zoo
🐄|vache animal ferme lait meuh|cow animal animals farm milk moo
🐷|tete cochon animal ferme porc visage|pig face animal bacon farm pork
🐖|cochon animal ferme gros jambon porc truie|pig animal bacon farm pork sow
🐗|sanglier game thrones animal|boar animal pig
🐽|groin animal cochon ferme flair museau porc sentir tete|pig nose animal face farm smell snout
🐏|belier animal astrologie corne ferme horoscope mouton zodiaque|ram aries animal horns male sheep zodiac
🐑|mouton animal brebis beler doux ferme laine lait|ewe animal baa farm female fluffy lamb
🐐|chevre capricorne animal astrologie ferme fromage horoscope lait zodiaque|goat capricorn animal farm milk zodiac
🐪|dromadaire animal bosse desert|camel animal desert dromedary hump one
🐫|chameau animal bosse deux bosses desert|two hump camel animal bactrian desert
🦙|lama alpaca alpaga animal guanaco laine llama perou vicuna|llama alpaca animal guanaco vicuna wool
🦒|girafe animal cou taches|giraffe animal spots
🐘|elephant animal pachyderme trompe|elephant animal
🦣|mammouth animal defenses extinction grand geant laineux|mammoth animal extinction large tusk wooly
🦏|rhinoceros animal corne|rhinoceros animal
🦛|hippopotame animal hippo|hippopotamus animal hippo
🐭|tete souris animal visage|mouse face animal
🐁|souris animal|mouse animal animals
🐀|rat animal|rat animal
🐹|hamster animal domestique tete visage|hamster animal face pet
🐰|tete lapin animal domestique dents|rabbit face animal bunny pet
🐇|lapin animal domestique|rabbit animal bunny pet
🐿️|ecureuil animal noisettes|chipmunk animal squirrel
🦫|castor animal barrage dents rongeur|beaver animal dam teeth
🦔|herisson animal piquant porc epic epines epineux|hedgehog animal spiny
🦇|chauve souris animal vampire|bat animal vampire
🐻|ours animal miel nounours brun teddy tete visage|bear animal face grizzly growl honey
🐻‍❄️|ours polaire arctique blanc|polar bear animal arctic white
🐨|koala australie animal|koala animal australia bear down face marsupial
🐼|panda animal tete visage|panda animal bamboo face
🦥|paresseux animal ai endormi lent|sloth lazy slow
🦦|loutre animal joueur mignon pecheur|otter animal fishing playful
🦨|mouffette animal odeur puer putois|skunk animal stink
🦘|kangourou austalie joey kangoo marsupial marsupiaux saut|kangaroo animal joey jump marsupial
🦡|blaireau animal ratel|badger animal honey pester
🐾|empreintes animaux pattes|paw prints feet paws print
🦃|dindon action graces animal dinde oiseau thanksgiving volaille|turkey bird gobble thanksgiving
🐔|poule animal coq ferme oiseau poulet volaille|chicken animal bird ornithology
🐓|coq animal oiseau volaille|rooster animal bird ornithology
🐣|poussin qui eclot animal bebe naissance naitre nouveau ne|hatching chick animal baby bird egg
🐤|poussin animal oiseau tete|baby chick animal bird ornithology
🐥|poussin face animal bebe nouveau ne oiseau|front facing baby chick animal bird newborn
🐦|oiseau animal ornithologie|bird animal ornithology
🐧|pingouin antarctique animal banquise manchot oiseau|penguin animal antarctica bird ornithology
🕊️|colombe animal oiseau paix rameau voler|dove bird fly ornithology peace
🦅|aigle animal oiseau rapace|eagle animal bird ornithology
🦆|canard animal coin oiseau|duck animal bird ornithology
🦢|cygne animal jeune oiseau vilain petit canard|swan animal bird cygnet duckling ornithology ugly
🦉|chouette animal hibou oiseau sage|owl animal bird ornithology wise
🦤|dodo dronte maurice animal espece eteinte extinction grand oiseau|dodo animal bird extinction large ornithology
🪶|plume leger oiseau plumage voler ecrire ecrivain|feather bird flight light plumage
🦩|flamant animal oiseau rose tropical|flamingo animal bird flamboyant ornithology tropical
🦚|paon animal bel oiseau colore fier fiere paonne pretentieux|peacock animal bird colorful ornithology ostentatious peahen
🦜|perroquet animal oiseau parle pirate repete|parrot animal bird ornithology pirate talk
🐸|grenouille animal crapaud tete|frog animal face
🐊|crocodile alligator animal caiman reptile zoo|crocodile animal zoo
🐢|tortue animal carapace lentement reptile|turtle animal terrapin tortoise
🦎|lezard animal reptile|lizard animal reptile
🐍|serpent animal reptile sonnette venin|snake ophiuchus animal bearer serpent zodiac
🐲|tete dragon animal mythe tradition|dragon face animal fairy fairytale tale
🐉|dragon chine game thrones animal chinois mythe tradition|dragon animal fairy fairytale knights tale
🦕|sauropode animal brachiosaure brontosaure dinosaure diplodocus|sauropod brachiosaurus brontosaurus dinosaur diplodocus
🦖|rex tyrannosaurus animal dinosaure tyrannosaure|rex tyrannosaurus dinosaur
🐳|baleine soufflant par son event animal mer ocean plage|spouting whale animal beach face ocean
🐋|baleine animal mer ocean plage|whale animal beach ocean
🐬|dauphin flipper animal mer ocean plage|dolphin animal beach flipper ocean
🦭|phoque animal lion mer ocean otarie|seal animal lion ocean sea
🐟|poisson poissons alimentation animal astrologie horoscope manger nourriture repas|fish pisces animal dinner fishes fishing zodiac
🐠|poisson tropical animal|tropical fish animal fishes
🐡|poisson lune animal|blowfish animal fish
🦈|requin dents mer animal poisson|shark animal fish
🐙|pieuvre animal creature mer mollusque ocean poulpe|octopus animal creature ocean
🐚|coquille spirale animal conque coquillage mer plage|spiral shell animal beach conch sea
🦀|crabe cancer animal astrologie horoscope mer pinces plage zodiaque|crab cancer zodiac
🦞|homard animal bisque fruit mer fruits pinces|lobster animal bisque claws seafood
🦐|crevette aliment crustace fruits mer nourriture|shrimp food shellfish small
🦑|calamar aliment animal encornet mollusque nourriture|squid animal food mollusk
🦪|huitre coquillage coquille mollusque perle|oyster diving pearl
🐌|escargot animal jardin lentement nature|snail animal escargot garden nature slug
🦋|papillon animal insecte mignon printemps|butterfly insect pretty
🐛|chenille animal insecte jardin|bug animal garden insect
🐜|fourmi animal insecte jardin|ant animal garden insect
🐝|abeille animal bourdon guepe insecte miel nature printemps|honeybee animal bee bumblebee honey insect nature
🪲|scarabee animal insecte|beetle animal bug insect
🐞|coccinelle animal bete insecte jardin nature|lady beetle animal garden insect ladybird ladybug
🦗|criquet animal insecte sauterelle|cricket orthoptera animal bug grasshopper insect
🪳|cafard animal blatte coquerelle insecte nuisible|cockroach animal insect pest roach
🕷️|araignee animal insecte|spider animal insect
🕸️|toile araignee|spider web
🦂|scorpion animal astrologie desert horoscope zodiaque|scorpion scorpio scorpius zodiac
🦟|moustique fievre infection insecte maladie malaria piqure virus|mosquito bite disease fever insect malaria pest
🪰|mouche animal asticot insecte maladie nuisible pourrissement puanteur putrefaction|fly animal disease insect maggot pest rotting
🪱|lombric animal annelide insecte parasite ver terre|worm animal annelid earthworm parasite
🦠|microbe amibe bacterie biologie microorganisme phagocytose pseudopode science virus|microbe amoeba bacteria science virus
💐|bouquet amoureux anniversaire fleur fleurs plante rendez vous roses|bouquet anniversary birthday date flower love plant
🌸|fleur cerisier bourgeon plante printemps|cherry blossom flower plant spring springtime
💮|fleur blanche|white flower
🏵️|rosette plante|rosette plant
🌹|rose saint valentin amour beaute fleur plante rouge|rose beauty elegant flower love plant red
🥀|fleur fanee mort rose|wilted flower dying
🌺|hibiscus fleur plante|hibiscus flower plant
🌻|tournesol champs fleur plante soleil|sunflower flower outdoors plant sun
🌼|bourgeon bouton or dent lion fleur pissenlit plante printemps|blossom buttercup dandelion flower plant
🌷|tulipe bourgeon fleur plante printemps|tulip blossom flower growth plant
🌱|jeune pousse germe plant plante plantule pousser printemps semis|seedling plant sapling sprout young
🪴|plante pot decoration ennuyeux faire pousser interieur nature prendre|potted plant decor grow house nurturing pot
🌲|conifere arbre feuilles persistantes foret pin plante sapin noel|evergreen tree christmas forest pine
🌳|arbre feuilles caduques feuillu foret nature plante|deciduous tree forest green habitat shedding
🌴|palmier arbre cocotier plage plante tropical tropiques|palm tree beach plant tropical
🌵|cactus desert nature piquant plante secheresse epines|cactus desert drought nature plant
🌾|plant riz grain plante|sheaf rice ear grain grains plant
🌿|feuille arbre feuilles plante|herb leaf plant
☘️|trefle irlande plante|shamrock irish plant
🍀|trefle quatre feuilles irlande chance plante porte bonheur|four leaf clover irish lucky plant
🍁|feuille erable automne morte tomber|maple leaf falling
🍂|feuille morte automne feuilles mortes tomber|fallen leaf autumn fall falling
🍃|feuille virevoltante bourrasque souffle tourbillon feuilles vent virevolter|leaf fluttering wind blow flutter
🍄|champignon mario veneneux plante|mushroom fungus toadstool`,
  ],
  [
    "Nourriture",
    `🍇|raisin fruit nourriture|grapes dionysus fruit grape
🍈|melon fruit|melon cantaloupe fruit
🍉|pasteque fruit|watermelon fruit
🍊|mandarine agrume clementine fruit nourriture orange vitamine|tangerine citrus fruit nectarine orange vitamin
🍋|citron acide agrume fruit nourriture zeste|lemon citrus fruit sour
🍌|banane fruit nourriture potassium|banana fruit potassium
🍍|ananas fruit nourriture tropical|pineapple colada fruit pina tropical
🥭|mangue fruit nourriture tropical tropique|mango food fruit tropical
🍎|pomme rouge fruit nourriture|red apple diet food fruit health ripe
🍏|pomme verte fruit nourriture|green apple fruit
🍐|poire fruit nourriture|pear fruit
🍑|peche fruit nourriture|peach fruit
🍒|cerises cerise fruit nourriture|cherries berries cherry fruit red
🍓|fraise fruit nourriture|strawberry berry fruit
🫐|myrtilles airelles baies bleu bleuets fruit nourriture violet|blueberries berries berry bilberry blue blueberry food
🥝|kiwi fruit nourriture|kiwi fruit food
🍅|tomate fruit legume nourriture plante|tomato food fruit vegetable
🫒|olive aliment aperitif apero nourriture olivier rameau|olive food
🥥|noix coco fruit nourriture palmier pina colada|coconut colada palm pina
🥑|avocat fruit nourriture|avocado food fruit
🍆|aubergine legume nourriture|eggplant aubergine vegetable
🥔|pomme terre legume nourriture patate puree|potato food vegetable
🥕|carotte legume nourriture|carrot food vegetable
🌽|epi mais ferme nourriture|ear corn crops farm maize maze
🌶️|piment rouge nourriture piquant|hot pepper
🫑|poivron legume piment rouge vert|bell pepper capsicum food vegetable
🥒|concombre cornichon legume nourriture|cucumber food pickle vegetable
🥬|legume feuilles vertes bok choy chou chinois frise pomme|leafy green bok burgers cabbage choy kale
🥦|brocoli broccoli chou sauvage legume|broccoli cabbage wild
🧄|ail aromate assaisonnement condiment legume vampire|garlic flavoring
🧅|oignon assaisonnement condiment legume ognon|onion flavoring
🥜|cacahuetes arachide cacahuete noisette nourriture|peanuts food nut peanut vegetable
🌰|chataigne marron nourriture plante|chestnut almond plant
🍞|pain miche nourriture mie|bread carbs food grain loaf restaurant toast
🥐|croissant nourriture pain petit dejeuner viennoiserie|croissant bread breakfast crescent food french roll
🥖|baguette nourriture pain|baguette bread food french
🫓|galette arepa gordita lavash naan nourriture pain plat pita|flatbread arepa bread food gordita lavash naan
🥨|bretzel nourriture torsade|pretzel convoluted twisted
🥯|bagel boulangerie petit dejeuner sandwich schmear|bagel bakery bread breakfast schmear
🥞|pancakes crepe gouter nourriture pancake petit dejeuner|pancakes breakfast crepe food hotcake pancake
🧇|gaufre brunch gourmandise gouter moule petit dejeuner patisserie|waffle breakfast indecisive iron
🧀|part fromage nourriture|cheese wedge
🍖|viande os nourriture|meat bone
🍗|cuisse poulet dinde nourriture os volaille|poultry leg bone chicken drumstick hungry turkey
🥩|morceau viande cotelette porc agneau nourriture steak rouge|cut meat chop lambchop porkchop red steak
🥓|lard bacon nourriture porc viande|bacon breakfast food meat
🍔|hamburger burger cheeseburger fast food nourriture|hamburger burger eat fast food hungry
🍟|frites fast food potatoes potat|french fries fast food
🍕|pizza fromage nourriture part pepperoni tranche|pizza cheese food hungry pepperoni slice
🌭|hot dog nourriture saucisse francfort|hot dog frankfurter hotdog sausage
🥪|sandwich nourriture pain mie pique nique|sandwich bread
🌮|taco mexicain nourriture|taco mexican
🌯|burrito kebab mexicain wrap|burrito mexican wrap
🫔|tamal mexicain nourriture pamonha papillote|tamale food mexican pamonha wrapped
🥙|kebab falafel nourriture pain pita|stuffed flatbread falafel food gyro kebab
🧆|falafels boulette boulettes falafel pois chiches seitan soja viande|falafel chickpea meatball
🥚|uf nourriture|egg breakfast food
🍳|uf plat cuisine friture nourriture petit dejeuner poele frire|cooking breakfast easy egg fry frying over
🥘|plat mitonne espagne casserole paella poele riz|shallow pan food casserole paella
🍲|marmite nourriture ragout|pot food soup stew
🫕|fondue suisse bourguignonne chocolat fromage plat poelon savoyarde ski|fondue cheese chocolate food melted pot ski
🥣|bol cuillere congee cereales dejeuner petit soupe|bowl spoon breakfast cereal congee oatmeal porridge
🥗|salade verte nourriture|green salad food
🍿|pop corn cinema nourriture|popcorn corn movie pop
🧈|beurre gras produit laitier|butter dairy
🧂|sel condiment saliere sale saveur|salt condiment flavor mad salty shaker taste
🥫|aliments conserve boite nourriture|canned food can
🍱|boite dejeuner bento nourriture|bento box food
🍘|galette riz cracker nourriture|rice cracker food
🍙|boulette riz japonais nourriture onigiri plat|rice ball japanese food
🍚|bol riz nourriture|cooked rice food
🍛|riz curry nourriture|curry rice food
🍜|bol fumant nouilles nourriture ramen vapeur|steaming bowl chopsticks food noodle pho ramen
🍝|spaghetti italien nourriture pates restaurant sauce bolognaise|spaghetti food meatballs pasta restaurant
🍠|patate douce nourriture four|roasted sweet potato food
🍢|brochette poisson fruits mer nourriture restaurant|oden food kebab restaurant seafood skewer stick
🍣|sushi japonais nourriture poisson riz|sushi food
🍤|beignet crevette|fried shrimp prawn tempura
🍥|croquette poisson gateau narutomaki nourriture restaurant surimi|fish cake swirl food pastry restaurant
🥮|gateau lune automne festival moon cake yuebing|moon cake autumn festival yuebing
🍡|brochette bonbons dango dessert japonais nourriture|dango japanese dessert skewer stick sweet
🥟|boulette pate dumpling empanada gyoza jiaozi pierogi potsticker ravioli|dumpling empanada gyoza jiaozi pierogi potsticker
🥠|biscuit chinois nourriture prophetie|fortune cookie prophecy
🥡|boite emporter baguettes carton chinois nourriture|takeout box chopsticks delivery food oyster pail
🍦|glace italienne cornet dessert nourriture sucre|soft ice cream dessert food icecream restaurant
🍧|granite coupe glace creme glacee dessert nourriture restaurant sucre|shaved ice dessert restaurant sweet
🍨|glace coupe creme glacee dessert nourriture restaurant sucre|ice cream dessert food restaurant sweet
🍩|doughnut dessert donut gouter nourriture sucrerie sucre|doughnut breakfast dessert donut food sweet
🍪|cookie biscuit dessert gouter gateau nourriture pepites chocolat sucre|cookie chip chocolate dessert sweet
🎂|gateau anniversaire bougies dessert fete gouter joyeux nourriture patisserie|birthday cake bday celebration dessert happy pastry
🍰|gateau sable dessert gouter nourriture patisserie sucre|shortcake cake dessert pastry slice sweet
🧁|cupcake dessert muffin patisserie sucre sucrerie|cupcake bakery dessert sprinkles sugar sweet treat
🥧|tarte decoration garniture gateau nourriture pate patisserie fruits tourte|pie apple filling fruit meat pastry pumpkin
🍫|barre chocolatee chocolat dessert gouter nourriture sucre|chocolate bar candy dessert halloween sweet tooth
🍬|bonbon dessert gouter nourriture sucrerie sucre|candy cavities dessert halloween restaurant sweet tooth
🍭|sucette dessert gouter nourriture sucrerie sucre|lollipop candy dessert food restaurant sweet
🍮|creme renversee dessert flan nourriture pudding sucre|custard dessert pudding sweet
🍯|pot miel nourriture ours sucre|honey pot barrel bear food honeypot jar
🍼|biberon boisson bebe lait naissance nouveau ne tetine|baby bottle babies birth born drink infant
🥛|verre lait boisson|glass milk drink
☕|boisson chaude cafe cafeine matin|hot beverage cafe caffeine chai coffee drink
🫖|theiere boisson chaude infusion|teapot brew drink food pot tea
🍵|tasse boisson sans anse|teacup without handle beverage cup drink oolong
🍶|sake boisson bouteille verre restaurant|sake bar beverage bottle cup drink restaurant
🍾|bouteille champagne alcool boisson bouchon felicitations fete pop|bottle popping cork bar drink
🍷|verre vin alcool bar boisson club restaurant|wine glass alcohol bar beverage booze club
🍸|cocktail alcool bar boisson club martini verre pied|cocktail glass alcohol bar booze club drink
🍹|cocktail tropical alcool bar boite fete tequila sunrise verre|tropical drink alcohol bar booze club cocktail
🍺|chope alcool bar biere boisson oktoberfest picoler pinte sante|beer mug alcohol ale bar booze drink
🍻|chopes biere alcool boisson sante tchin trinquer|clinking beer mugs alcohol bar booze bottoms
🥂|trinquer alcool champagne celebrer feter sante tchin verre verres|clinking glasses celebrate clink drink glass
🥃|verre tumbler alcool liqueur whisky|tumbler glass liquor scotch shot whiskey whisky
🥤|gobelet paille boisson eau jus fruit fruits soda verre|cup straw drink juice malt soda soft
🧋|perles boba boisson bubble tea bulle lait paille perle|bubble tea boba food milk pearl
🧃|briquette jus boisson carton fruits paille|beverage box juice straw sweet
🧉|mate boisson|mate drink
🧊|glacon cube froid glace iceberg|ice cold cube iceberg
🥢|baguettes hashi|chopsticks hashi jeotgarak kuaizi
🍽️|fourchette couteau assiette couverts cuisine restaurant table|fork knife plate cooking dinner eat
🍴|fourchette couteau couverts faim manger nourriture repas restaurant|fork knife breakfast breaky cooking cutlery delicious
🥄|cuillere couvert manger|spoon eat tableware
🔪|couteau cuisine arme chef outil|kitchen knife chef cooking hocho tool weapon
🏺|amphore grece verseau astrologie cuisine grec horoscope vase zodiaque|amphora aquarius cooking drink jug tool weapon`,
  ],
  [
    "Voyages et lieux",
    `🌍|globe tourne afrique europe terre espace presentant monde planete|globe showing europe africa earth world
🌎|globe tourne ameriques amerique terre espace presentant monde planete|globe showing americas earth world
🌏|globe tourne asie australie terre espace presentant monde planete|globe showing asia australia earth world
🌐|globe meridiens internet terrestre monde net toile|globe meridians earth internet web world worldwide
🗺️|carte monde planisphere voyage|world map
🗾|carte japon voyage|map japan
🧭|boussole compas direction magnetique navigation orientation|compass direction magnetic navigation orienteering
🏔️|montagne enneigee froid neige sommet voyage|snow capped mountain cold
⛰️|montagne nature sommet voyage|mountain
🌋|volcan lave nature eruption|volcano eruption mountain nature
🗻|mont fuji montagne nature sommet voyage|mount fuji mountain nature
🏕️|camping nature tente sapin voyage|camping
🏖️|plage parasol voyage|beach umbrella
🏜️|desert voyage|desert
🏝️|ile deserte cocotier palmier voyage|desert island
🏞️|parc national nature voyage|national park
🏟️|stade|stadium
🏛️|monument classique colonnes voyage|classical building
🏗️|construction batiment chantier grue|building construction crane
🧱|brique argile briques mortier mur wall voie|brick bricks clay mortar wall
🪨|rocher caillou dur lourd pierre roc roche solide|rock boulder heavy solid stone tough
🪵|bois arbre buche bucheron rondins tronc|wood log lumber timber
🛖|hutte abri case maison maisonnette yourte|hut home house roundhouse shelter yurt
🏘️|maisons batiment batiments maison pavillons|houses house
🏚️|maison abandonnee|derelict house home
🏠|maison batiment foyer simple pavillon residentiel|house building country heart home ranch settle
🏡|maison jardin foyer pavillon residentiel|house garden building country heart home ranch
🏢|immeuble bureaux ville|office building city cubical job
🏣|bureau poste japonais japon batiment japonaise voyage|japanese post office building
🏤|bureau poste batiment europeen|post office european building
🏥|hopital batiment docteur medecin urgences|hospital building doctor medicine
🏦|banque batiment|bank building
🏨|hotel batiment voyage|hotel building
🏩|love hotel amour batiment ur voyage|love hotel building
🏪|superette 24h 24 batiment magasin supermarche epicerie|convenience store 24 building hours
🏫|ecole batiment|school building
🏬|grand magasin batiment centre commercial|department store building
🏭|usine batiment|factory building
🏯|chateau japonais batiment voyage|japanese castle building
🏰|chateau batiment europeen voyage|castle european building
💒|mariage amour chapelle ur eglise|wedding chapel hitched nuptials romance
🗼|tour tokyo japon voyage|tokyo tower
🗽|statue liberte new york voyage|statue liberty new ny nyc york
⛪|eglise batiment chapelle chretien croix religion voyage|church christian bless chapel cross religion
🕌|mosquee islam musulman musulmane religion voyage|mosque muslim islam masjid religion
🛕|temple hindou bouddhisme pagode religion stupa bouddhiste|hindu temple
🕍|synagogue judaisme juif juive religion temple voyage|synagogue jew jewish judaism religion temple
⛩️|sanctuaire shinto religion voyage|shinto shrine religion
🕋|kaaba islam musulman musulmane religion voyage|kaaba muslim hajj islam religion umrah
⛲|fontaine eau|fountain
⛺|tente camping nature voyage|tent camping
🌁|brume brouillard voyage|foggy fog
🌃|nuit etoilee ville voyage etoiles|night stars star
🏙️|ville batiment voyage|cityscape city
🌄|soleil levant derriere montagnes lever matin nature voyage|sunrise over mountains morning sun
🌅|soleil levant lever matin nature voyage|sunrise morning nature sun
🌆|ville crepuscule coucher soleil immeubles soir tombee nuit voyage|cityscape at dusk building city evening landscape
🌇|coucher soleil ville crepuscule soir tombee nuit voyage|sunset building dusk sun
🌉|pont nuit|bridge at night
♨️|sources chaudes chaud source vapeur|hot springs hotsprings steaming
🎠|cheval manege|carousel horse entertainment
🎡|grande roue attractions parc|ferris wheel amusement park theme
🎢|montagnes russes attractions parc|roller coaster amusement park theme
💈|enseigne barbier coiffeur coiffure salon|barber pole cut fresh haircut shave
🎪|chapiteau cirque|circus tent
🚂|locomotive chemin fer machine vapeur moyen transport rail tchou|locomotive caboose engine railway steam train trains
🚃|wagon chemin fer moyen transport rail train tram tramway|railway car electric train tram travel trolleybus
🚄|tgv chemin fer moyen transport rail rapide train grande|high speed train railway shinkansen
🚅|train grande vitesse tgv chemin fer moyen transport rail|bullet train high speed nose railway shinkansen
🚆|train arrivee chemin fer moyen transport rail voyage|train arrived choo railway
🚇|metro moyen transport|metro subway travel
🚈|metro leger rer monorail moyen transport rail|light rail arrived monorail railway
🚉|gare rer chemin fer moyen transport rail train|station railway train
🚊|tramway rer moyen transport tram trolley trolleybus|tram trolleybus
🚝|monorail moyen transport vehicule|monorail vehicle
🚞|train montagne chemin fer moyen transport rail voyage wagon|mountain railway car trip
🚋|wagon tramway moyen transport tram trolleybus voiture voyage|tram car bus trolley trolleybus
🚌|bus moyen transport vehicule ecole|bus school vehicle
🚍|bus face qui arrive car moyen transport|oncoming bus cars
🚎|trolleybus bus moyen transport tram tramway trolley|trolleybus bus tram trolley
🚐|minibus bus moyen transport navette vehicule|minibus bus drive van vehicle
🚑|ambulance urgences vehicule|ambulance emergency vehicle
🚒|camion pompier pin pon|fire engine truck
🚓|voiture police flic patrouille vehicule|police car cops patrol
🚔|voiture police face qui arrive vehicule|oncoming police car
🚕|taxi moyen transport jaune uber vehicule|taxi cab cabbie car drive vehicle yellow
🚖|taxi face joe new york jaune uber voiture|oncoming taxi cab cabbie cars drove hail
🚗|voiture automobile conduire moyen transport voyage vehicule|automobile car driving vehicle
🚘|voiture face automobile conduire moyen transport qui arrive voyage|oncoming automobile car cars drove vehicle
🚙|vehicule utilitaire sport automobile conduire loisirs moyen transport voiture|sport utility vehicle car drive recreational sportutility
🛻|pick up auto camion benne camionnette pickup plateau poids|pickup truck automobile car flatbed pick up
🚚|camion livraison camionnette moyen transport vehicule|delivery truck car drive vehicle
🚛|semi remorque camion moyen transport poids lourd vehicule|articulated lorry car drive move semi truck
🚜|tracteur moyen transport vehicule|tractor vehicle
🏎️|voiture course automobile formule|racing car zoom
🏍️|moto course|motorcycle racing
🛵|scooter|motor scooter
🦽|fauteuil roulant manuel accessibilite handicap|manual wheelchair accessibility
🦼|fauteuil motorise accessibilite roulant handicap|motorized wheelchair accessibility
🛺|tuk rickshaw taxi thai tricycle|auto rickshaw tuk
🚲|velo bicyclette cyclisme moyen transport voyage|bicycle bike class cycle cycling cyclist gang
🛴|trottinette|kick scooter
🛹|planche roulettes glisse longboard skate skateboard|skateboard board skate skater wheels
🛼|patin roulettes derby roller roulette sport|roller skate blades skates sport
🚏|arret bus|bus stop busstop
🛣️|autoroute route voyage|motorway highway road
🛤️|voie ferree chemin fer rail train voyage|railway track train
🛢️|baril petrole|oil drum
⛽|pompe essence diesel gazole station|fuel pump diesel fuelpump gas gasoline station
🚨|gyrophare alarme alerte lumiere police sirene urgences voiture|police car light alarm alert beacon emergency
🚥|feu tricolore horizontal carrefour croisement circulation|horizontal traffic light intersection signal stop stoplight
🚦|feu tricolore vertical carrefour croisement circulation|vertical traffic light drove intersection signal stop
🛑|stop octogonal panneau signe|stop sign octagonal
🚧|travaux barriere|construction barrier
⚓|ancre bateau outil voyage|anchor ship tool
⛵|voilier bateau mer moyen transport plaisance voyage yacht|sailboat boat resort sailing sea yacht
🛶|canoe bateau rame ramer|canoe boat
🚤|hors bord bateau luxe moyen transport vedette voyage ete|speedboat billionaire boat lake luxury millionaire summer
🛳️|paquebot bateau croisiere voyage|passenger ship
⛴️|ferry bateau moyen transport voyage|ferry boat passenger
🛥️|bateau moteur|motor boat motorboat
🚢|navire titanic bateau croisiere moyen transport paquebot voyage|ship boat passenger travel
✈️|avion vol jet moyen transport voyage vehicule|airplane aeroplane fly flying jet plane travel
🛩️|petit avion moyen transport voyage|small airplane aeroplane plane
🛫|avion decollage depart moyen transport voyage|airplane departure aeroplane check departures plane
🛬|avion atterrissage arrivee moyen transport voyage|airplane arrival aeroplane arrivals arriving landing plane
🪂|parachute chute libre ascensionnel parapente sensations fortes|parachute hang glide parasail skydive
💺|siege chaise fauteuil place|seat chair
🚁|helicoptere helico moyen transport vehicule|helicopter copter roflcopter travel vehicle
🚟|train suspendu moyen transport voyage|suspension railway
🚠|telepherique montagne moyen transport ski telecabine|mountain cableway cable gondola lift ski
🚡|tramway aerien moyen transport telecabine|aerial tramway cable car gondola ropeway
🛰️|satellite espace|satellite space
🚀|fusee decollage espace moyen transport voyage|rocket launch rockets space travel
🛸|soucoupe volante ovni alien extraterrestre|flying saucer ufo aliens extra terrestrial
🛎️|cloche comptoir clochette hotel reception sonnette|bellhop bell hotel
🧳|bagage valise voyage|luggage bag packing roller suitcase travel
⌛|sablier chronometre minuteur sable temps|hourglass done sand time timer
⏳|sablier sable qui coule attendre chronometre minuteur temps|hourglass not done flowing hours sand timer
⌚|montre heure|watch clock time
⏰|reveil alarme attendre dring heure matin retard sonnerie|alarm clock hours hrs late time waiting
⏱️|chronometre heure temps|stopwatch clock time
⏲️|horloge heure minuteur temps|timer clock
🕰️|pendule horloge posee|mantelpiece clock time
🕛|midi minuit 12 heure horloge pile|twelve clock 12 00 time
🕧|midi minuit demie 00 30 12 heure horloge demi|twelve thirty 12 30 clock time
🕐|heure 13 horloge treize heures|one clock 00 time
🕜|heure demie 30 13 horloge treize heures trente|one thirty 30 clock time
🕑|deux heures 14 heure horloge quatorze|two clock 00 time
🕝|deux heures demie 14 30 heure horloge quatorze trente|two thirty 30 clock time
🕒|trois heures 15 heure horloge quinze|three clock 00 time
🕞|trois heures demie 15 30 heure horloge quinze trente|three thirty 30 clock time
🕓|quatre heures 16 seize|four clock 00 time
🕟|quatre heures demie 16 30 heure horloge seize trente|four thirty 30 clock time
🕔|cinq heures 17 dix sept heure horloge|five clock 00 time
🕠|cinq heures demie 17 30 dix sept trente heure|five thirty 30 clock time
🕕|six heures 18 dix huit heure horloge|six clock 00 time
🕡|six heures demie 18 30 dix huit trente heure|six thirty 30 clock
🕖|sept heures 19 dix neuf heure horloge|seven clock 00
🕢|sept heures demie 19 30 dix neuf trente heure|seven thirty 30 clock
🕗|huit heures 20 heure horloge vingt|eight clock 00 time
🕣|huit heures demie 20 30 heure horloge vingt trente|eight thirty 30 clock time
🕘|neuf heures 21|nine clock 00 time
🕤|neuf heures demie 21 30 heure horloge vingt trente|nine thirty 30 clock time
🕙|dix heures 10 22 heure horloge vingt deux|ten clock 10 00
🕥|dix heures demie 10 30 22 heure horloge vingt|ten thirty 10 30 clock time
🕚|onze heures 11 23 heure horloge vingt trois|eleven clock 11 00 time
🕦|onze heures demie 11 30 23 heure horloge vingt|eleven thirty 11 30 clock time
🌑|nouvelle lune espace sombre|new moon dark space
🌒|lune croissante espace nuit|waxing crescent moon dreams space
🌓|premier quartier lune espace nuit|first quarter moon space
🌔|lune gibbeuse croissante croissant espace gibbeux nuit|waxing gibbous moon space
🌕|pleine lune espace nuit|full moon space
🌖|lune gibbeuse decroissante decroissant espace gibbeux nuit|waning gibbous moon space
🌗|dernier quartier lune espace|last quarter moon space
🌘|lune decroissante croissant espace descendante nuit|waning crescent moon space
🌙|croissant lune ramadan espace nuit|crescent moon ramadan space
🌚|nouvelle lune visage espace nuit|new moon face space
🌛|premier quartier lune visage croissant espace nuit|first quarter moon face space
🌜|dernier quartier lune visage croissant nuit|last quarter moon face dreams
🌡️|thermometre meteo|thermometer weather
☀️|soleil beau temps brillant espace grand meteo rayons|sun bright rays space sunny weather
🌝|pleine lune visage nuit sourire|full moon face bright
🌞|soleil visage chaleur chaud ensoleille jour lumiere meteo plage|sun face beach bright day heat shine
🪐|planete anneaux saturne saturnien saturnienne|ringed planet saturn saturnine
⭐|etoile astronomie nuit|star astronomy medium stars white
🌟|etoile brillante nuit etoilee succes eclat etincelant etincelle|glowing star glittery glow night shining sparkle
🌠|etoile filante espace nuit|shooting star falling night space
🌌|voie lactee espace|milky way space
☁️|nuage gris meteo|cloud weather
⛅|soleil derriere nuages cache meteo nuage nuageux|sun behind cloud cloudy weather
⛈️|nuage eclair pluie meteo orage|cloud lightning rain thunder thunderstorm
🌤️|soleil derriere petit nuage cache meteo|sun behind small cloud weather
🌥️|soleil derriere gros nuage cache meteo|sun behind large cloud weather
🌦️|soleil derriere nuage pluie cache gouttes meteo|sun behind rain cloud weather
🌧️|nuage pluie averse gouttes mauvais temps meteo|cloud rain weather
🌨️|nuage neige flocons froid hiver meteo|cloud snow cold weather
🌩️|nuage eclair orage orageux temps|cloud lightning weather
🌪️|tornade cyclone meteo nuage tourbillon|tornado cloud weather whirlwind
🌫️|brouillard brume fog meteo nuage|fog cloud weather
🌬️|vent visage meteo nuage souffle|wind face blow cloud
🌀|cyclone spirale tourbillon typhon vertige|cyclone dizzy hurricane twister typhoon weather
🌈|arc ciel gay pride lgbtqia bisexuelle homosexuelle lesbienne meteo|rainbow gay genderqueer glbt glbtq lesbian lgbt
🌂|parapluie ferme meteo pluie|closed umbrella clothing rain
☂️|parapluie ouvert pluie|umbrella clothing rain
☔|parapluie gouttes pluie meteo|umbrella rain drops clothing drop weather
⛱️|parasol sol meteo parapluie plage pluie soleil voyage|umbrella ground rain sun
⚡|haute tension courant danger nature orage symbole vitesse eclair|high voltage danger electric electricity lightning nature
❄️|flocon neige froid meteo|snowflake cold snow weather
☃️|bonhomme neige flocons|snowman cold man snow
⛄|bonhomme neige sans flocons froid|snowman without snow cold man
☄️|comete espace meteore|comet space
🔥|feu allumer bruler chaud flamme fournaise incendie|fire af burn flame hot lit litaf
💧|goutte eau bd froid larme meteo nature pluie sueurs|droplet cold comic drop nature sad sweat
🌊|vague kanagawa eau lame large maree mer nature ocean|water wave nature ocean surf surfer surfing`,
  ],
  [
    "Activités",
    `🎃|citrouille halloween lanterne|jack lantern celebration halloween pumpkin
🎄|sapin noel arbre fete fetes guirlandes|christmas tree celebration
🎆|feu artifice 14 juillet fete|fireworks boom celebration entertainment yolo
🎇|cierge magique 14 juillet artifice feu fete etincelle etincelles|sparkler boom celebration fireworks sparkle
🧨|petard dynamite explosif explosive feu artifice tnt etincelle|firecracker dynamite explosive fire fireworks light pop
✨|etincelles magie nuit etoilee scintiller etoile etoiles|sparkles magic sparkle star
🎈|ballon gonflable anniversaire baudruche fete|balloon birthday celebrate celebration
🎉|cotillons anniversaire fete super|party popper awesome birthday celebrate celebration excited
🎊|confettis anniversaire fete|confetti ball celebrate celebration party woohoo
🎋|arbre ux japon tanabata fete prieres|tanabata tree japanese banner celebration
🎍|bambou decoratif fete japonais plante|pine decoration japanese bamboo celebration plant
🎎|poupees japonaises japon festival|japanese dolls celebration doll festival
🎏|koinobori carpe fete|carp streamer celebration
🎐|carillon eolien clochette fete vent|wind chime bell celebration
🎑|ceremonie lune|moon viewing ceremony celebration
🧧|enveloppe rouge argent bonne chance cadeau hongbao lai see|red envelope gift good hongbao lai luck
🎀|ruban fete ud rose|ribbon celebration
🎁|cadeau noel anniversaire emballe fete ud surprise|wrapped gift birthday bow box celebration christmas
🎗️|ruban memoire souvenir|reminder ribbon celebration
🎟️|billet entree place spectacle|admission tickets ticket
🎫|billet place spectacle|ticket admission stub
🎖️|medaille militaire|military medal award celebration
🏆|trophee champion championne coupe gagner prix victoire|trophy champion champs prize slay sport victory
🏅|medaille sportive champion championne or sport vainqueur victoire|sports medal award gold winner
🥇|medaille or 1er premier|1st place medal first gold
🥈|medaille argent 2e deuxieme|2nd place medal second silver
🥉|medaille bronze 3e troisieme|3rd place medal bronze third
⚽|ballon football balle sport|soccer ball football futbol sport
⚾|baseball balle sport|baseball ball sport
🥎|softball balle gant sports|softball ball glove sports underarm
🏀|basket ballon ball panier sport|basketball ball hoop sport
🏐|volley ball ballon jeu match sport|volleyball ball game
🏈|football americain super bowl ballon sport|american football ball bowl sport super
🏉|rugby ballon sport|rugby football ball sport
🎾|tennis balle sport|tennis ball racquet sport
🥏|disque volant discoplane frisbee sport ultimate ultime passe|flying disc ultimate
🎳|bowling boule jeu partie quilles sport strike|bowling ball game sport strike
🏏|cricket balle batte jeu match sport|cricket game ball bat
🏑|hockey gazon balle crosse sport|field hockey ball game stick
🏒|hockey glace crosse palet sport|ice hockey game puck stick
🥍|crosse balle but lacrosse raquette sport|lacrosse ball goal sports stick
🏓|ping pong balle jeu partie raquette sport tennis table|ping pong ball bat game paddle pingpong
🏸|badminton jeu match raquette sport volant|badminton birdie game racquet shuttlecock
🥊|gant boxe sport|boxing glove
🥋|tenue arts martiaux judo karate kimono sport taekwondo|martial arts uniform judo karate taekwondo
🥅|cage but filet sport|goal net
⛳|drapeau golf sport trou|flag hole golf sport
⛸️|patin glace patiner patinoire sport|ice skate skating
🎣|peche ligne canne sport|fishing pole entertainment fish sport
🤿|masque plongee apnee tuba plonger snorkeling|diving mask scuba snorkeling
🎽|maillot course athletisme pied jogging running sport tee shirt|running shirt athletics sash
🎿|ski neige sport|skis ski snow sport
🛷|luge glisser neige traineau|sled luge sledge sleigh snow toboggan
🥌|pierre curling granit jeu match partie sport|curling stone game rock
🎯|mille cible flechettes jeu|bullseye bull dart direct entertainment game hit
🪀|yoyo descendre jouet monter osciller|yo fluctuate toy
🪁|cerf volant planer voler|kite fly soar
🔫|pistolet eau arme feu flingue revolver|water pistol gun handgun revolver tool weapon
🎱|boule billard magique huit jeu pool|pool ball 8ball billiard eight game
🔮|boule cristal avenir magie voyant voyante|crystal ball fairy fairytale fantasy fortune future
🪄|baguette magique abracadabra magicien magie sorcier sorciere sort tour|magic wand magician witch wizard
🎮|jeu video joystick manette playstation xbox|video game controller entertainment
🕹️|manette jeu video joystick|joystick game video videogame
🎰|machine sous casino jeu|slot machine casino gamble gambling game slots
🎲|hasard jeu|game die dice entertainment
🧩|piece puzzle assemblage indice interloque manquante enigme|puzzle piece clue interlocking jigsaw
🧸|ours peluche jeu jouet nounours|teddy bear plaything plush stuffed toy
🪅|pinata mai bonbons cinco mayo confiseries fete mexicain|pinata candy celebrate celebration cinco festive mayo
🪆|poupees russes emboite empiler jouet matriochka poupee gigogne russe|nesting dolls babooshka baboushka babushka doll matryoshka
♠️|pique carte couleur jeu|spade suit card game
♥️|ur cartes jouer couleur jeu rouge|heart suit card emotion game hearts
♦️|carreau carreaux carte couleur jeu|diamond suit card game
♣️|trefle cartes jouer couleur jeu noir|club suit card clubs game
♟️|pion echec duper sacrifiable|chess pawn dupe expendable
🃏|carte joker cartes jouer jeu|joker card game wildcard
🀄|dragon rouge mahjong jeu mah jong|mahjong red dragon game
🎴|jeu fleurs carte jouer fleur japonais|flower playing cards japanese card game
🎭|spectacle vivant acteur actrice art masque theatre|performing arts actor actress art entertainment mask
🖼️|cadre image art musee peinture tableau encadre|framed picture art frame museum painting
🎨|palette peinture art artiste couleurs musee peindre peintre|artist palette art artsy arty colorful creative
🧵|bobine fil aiguille coudre couture ficelle|thread needle sewing spool string
🪡|aiguille coudre broderie couture fil points suture tailleur|sewing needle embroidery sew stitches sutures tailoring
🧶|fil boule crochet laine pelote tricot|yarn ball crochet knit
🪢|ud attacher corde entrelacer lien noue tordre|knot cord rope tangled tie twine twist`,
  ],
  [
    "Objets",
    `👓|lunettes vue accessoire vetements yeux il|glasses clothing eye eyeglasses eyewear
🕶️|lunettes soleil noires|sunglasses dark eye eyewear glasses
🥽|lunettes chimiste labo piscine protection soudage soudure masque natation|goggles dive eye protection scuba swimming welding
🥼|blouse blanche docteur experience experimentation labo laboratoire manteau blanc|lab coat clothes doctor dr experiment jacket
🦺|gilet securite chantier fluo jaune orange surete visibilite|safety vest emergency
👔|cravate chemise travail vetements|necktie clothing employed serious shirt tie
👕|shirt bleu chemise courses decontracte polo shopping tee vetements|shirt blue casual clothes clothing collar dressed
👖|jean bleu courses denim pantalon shopping vetements week end|jeans blue casual clothes clothing denim dressed
🧣|foulard cou froid glagla vetements echarpe|scarf bundle cold neck up
🧤|gants gant main vetements|gloves hand
🧥|manteau froid glagla veste vetements|coat brr bundle cold jacket up
🧦|chaussettes pieds vetements|socks stocking
👗|robe courses jolie shopping vetements elegante|dress clothes clothing dressed fancy shopping
👘|kimono vetements|kimono clothing comfortable
🥻|sari inde mode robe traditionnel vetement|sari clothing dress
🩱|maillot bain piece|one piece swimsuit bathing suit
🩲|slip maillot bain sous vetement piece|briefs bathing one piece suit swimsuit underwear
🩳|short baignade calecon maillot bain piscine plage sous vetement|shorts bathing pants suit swimsuit underwear
👙|bikini maillot bain nager piscine plage vetements|bikini bathing beach clothing pool suit swim
👚|vetements femme chemise chemisier courses shopping|woman clothes blouse clothing collar dress dressed
👛|porte monnaie accessoire courses sac main shopping vetements|purse clothes clothing coin dress fancy handbag
👜|sac main accessoire courses shopping vetements|handbag bag clothes clothing dress lady purse
👝|pochette accessoire sac main trousse vetements|clutch bag clothes clothing dress handbag pouch
🛍️|sacs shopping achats courses sac|shopping bags bag hotel
🎒|cartable sac dos ecole|backpack backpacking bag bookbag education rucksack satchel
🩴|tong claquettes mer plage sandales tatanes tongs ete|thong sandal beach flip flop sandals shoe
👞|chaussure homme accessoire coup pied courses marron shopping vetements|man shoe brown clothes clothing feet foot
👟|chaussure sport accessoire athletisme basket coup pied courir courses|running shoe athletic clothes clothing fast kick
🥾|chaussure randonnee camping marche chaussures chantier montagne securite marron|hiking boot backpacking brown camping outdoors shoe
🥿|chaussure plate ballerine sans lacets chaussures plates mule vetements|flat shoe ballet comfy flats slip slipper
👠|chaussure talon haut accessoire femme courses mode shopping stilletto|high heeled shoe clothes clothing dress fashion
👡|sandale femme chaussure talon haut vetements|woman sandal clothing shoe
🩰|chaussons danse ballerines ballet chaussures classique|ballet shoes dance
👢|botte femme accessoire chaussure courses shopping vetements|woman boot clothes clothing dress shoe shoes
👑|couronne accessoire famille royale monarchie monarque reine roi royaute|crown clothing family king medieval queen royal
👒|chapeau femme vetements|woman hat clothes clothing garden hats party
🎩|haut forme accessoire chapeau magie vetements elegant|top hat clothes clothing fancy formal magic
🎓|toque universitaire accessoire chapeau diplome universite vetements etudiant|graduation cap celebration clothing education hat scholar
🧢|casquette americaine baseball cap chapeau vetements|billed cap baseball bent dad hat
🪖|casque militaire armee guerre guerrier protection soldat equipement|military helmet army soldier war warrior
⛑️|casque secouriste assistance croix blanche sauveteur secours|rescue worker helmet aid cross face hat
📿|chapelet accessoire collier perles priere religion vetements|prayer beads clothing necklace religion
💄|rouge levres cosmetiques maquillage rendez vous|lipstick cosmetics date makeup
💍|bague alliance amour brillant diamant fiancailles mariage solitaire etincelant|ring diamond engaged engagement married romance shiny
💎|pierre precieuse argent bijou diamant fiancailles joyau mariage romantique|gem stone diamond engagement jewel money romance
🔇|muet chut enceinte haut parleur barre silence son sourdine|muted speaker mute quiet silent sound
🔈|volume enceintes faible enceinte haut parleur son bas|speaker low volume soft sound
🔉|volume enceintes moyen enceinte haut parleur son|speaker medium volume sound
🔊|volume enceintes eleve enceinte fort haut parleur musique son|speaker high volume loud music sound
📢|haut parleur communication fort message megaphone son|loudspeaker address communication loud public sound
📣|porte voix encourager hourra manifestation megaphone|megaphone cheering sound
📯|cor postal facteur poste|postal horn post
🔔|cloche clochette sonner|bell break church sound
🔕|alarme desactivee barree cloche silence|bell slash forbidden mute no not prohibited
🎼|partition musique note|musical score music note
🎵|note musique|musical note music sound
🎶|notes musique note partition|musical notes music note sound
🎙️|micro studio chant enregistrement microphone musique|studio microphone mic music
🎚️|curseur niveau musique|level slider music
🎛️|boutons reglage commande controle musique reglages|control knobs music
🎤|micro chanter karaoke microphone musique|microphone karaoke mic music sing sound
🎧|casque musique son ecouteur ecouteurs|headphone earbud sound
📻|radio actualites communication loisirs musique video|radio entertainment tbt video
🎷|saxophone instrument musique|saxophone instrument music sax
🎺|trompette instrument musique|trumpet instrument music
🪗|accordeon bandoneon concert concertina instrument musique melodie piano bretelles|accordion box concertina instrument music squeeze squeezebox
🎸|guitare electrique instrument musique|guitar instrument music strat
🎹|piano clavier instrument musique touches|musical keyboard instrument music piano
🎻|violon instrument musique|violin instrument music
🪕|banjo cordes instrument musique|banjo music stringed
🥁|batterie baguette baguettes musique tambour|drum drumsticks music
🪘|djembe battement conga instrument musique percussions rythme tambour|long drum beat conga instrument rhythm
📱|telephone portable communication smartphone|mobile phone cell communication telephone
📲|appel entrant communication recevoir smartphone telephone portable fleche|mobile phone arrow build call cell communication
☎️|telephone rouge|telephone phone
📞|combine telephonique communication telephone|telephone receiver communication phone voip
📟|bipeur bip communication pager|pager communication
📠|fax communication telecopieur|fax machine communication
🔋|pile|battery
🔌|cable fiche electrique branche prise electricite|electric plug electricity
💻|ordinateur portable bureau travail|laptop computer office pc personal
🖥️|ordinateur bureau moniteur|desktop computer monitor
🖨️|imprimante imprimer ordinateur|printer computer
⌨️|clavier informatique ordinateur|keyboard computer
🖱️|souris ordinateur informatique|computer mouse
🖲️|boule commande informatique ordinateur souris trackball|trackball computer
💽|disque ordinateur minidisc|computer disk minidisk optical
💾|disquette disque informatique ordinateur|floppy disk computer
💿|cd dvd blu ray disque|optical disk cd blu ray computer dvd
📀|dvd cd blu ray disque|dvd blu ray cd computer disk optical
🧮|abaque boulier calcul calculation math mathematiques|abacus calculation calculator
🎥|camera cinema film filmer realisateur realisatrice video|movie camera bollywood cinema film hollywood record
🎞️|pellicule bande cinema film|film frames cinema movie
📽️|projecteur cinematographique cinema film video|film projector cinema movie video
🎬|clap action film ca tourne|clapper board action movie
📺|televiseur tv petit ecran tele television|television tv video
📷|appareil photo selfie video|camera photo selfie snap tbt trip video
📸|appareil photo flash|camera flash video
📹|camescope camera filmer video|video camera camcorder tbt
📼|cassette video magnetoscope vhs videocassette vintage|videocassette old school tape vcr vhs video
🔍|loupe orientee gauche agrandir chercher detective recherche|magnifying glass tilted left lab pointing science
🔎|loupe orientee droite agrandir chercher detective recherche|magnifying glass tilted right contact lab pointing
🕯️|bougie chandelle lumiere|candle light
💡|ampoule bd allumer bande dessinee dessin idee lampe lumiere|light bulb comic electric idea
🔦|torche lampe electrique lumiere outil|flashlight electric light tool torch
🏮|lampion rouge japonais lanterne lumiere restaurant|red paper lantern bar light restaurant
🪔|diya diwali fete inde huile lampe beurre arti|diya lamp light oil
📔|carnet couverture cahier livre ecole ecrire|notebook decorative cover book decorated education school
📕|livre ferme apprendre enseignement lire litterature rouge manuel scolaire|closed book education
📖|livre ouvert apprendre bibliotheque enseignement lecture lire litterature manuel|open book education fantasy knowledge library novels
📗|livre vert apprendre bibliotheque enseignement lecture lire litterature manuel|green book education fantasy library reading
📘|livre bleu apprendre lecture lire litterature manuel scolaire roman|blue book education fantasy library reading
📙|livre orange apprendre lecture lire litterature manuel scolaire roman|orange book education fantasy library reading
📚|livres apprendre bibliotheque enseignement lecture lire litterature manuels scolaires|books book education fantasy knowledge library novels
📓|carnet cahier ecrire|notebook
📒|carnet compte cahier classeur grand livre|ledger notebook
📃|page enroulee document|page curl document paper
📜|parchemin papier|scroll paper
📄|page document|page facing up document paper
📰|journal actualites communication gros titres presse|newspaper communication news paper
🗞️|journal roule actualites presse|rolled up newspaper news paper
📑|signets marque marqueur onglets signet|bookmark tabs mark marker
🔖|marque page marqueur signet|bookmark mark
🏷️|etiquette|label tag
🪙|piece argent euro fortune metal or monnaie riche sou|coin dollar euro gold metal money rich
💰|sac plein argent avare banque dollar parier payer|money bag bank bet billion cash cost
💴|billet yens argent banque payer|yen banknote bank bill currency money note
💵|billet dollars argent banque dollar payer|dollar banknote bank bill currency money note
💶|billet euros argent banque payer|euro banknote 100 bank bill currency money
💷|billet livres argent banque payer|pound banknote bank bill billion cash currency
💸|billet ailes argent banque dollars payer|money wings bank banknote bill billion cash
💳|carte bancaire argent banque credit payer|credit card bank cash charge money pay
🧾|recu compta comptabilite comptable facture faire comptes justificatif preuve|receipt accounting bookkeeping evidence invoice proof
💹|courbe yen hausse banque croissance devise graphique marche monnaie|chart increasing yen bank currency graph growth
✉️|enveloppe courrier electronique mail lettre message|envelope mail email letter
📧|mail courriel courrier electronique lettre message|mail email letter
📨|message recu courriel courrier electronique mail enveloppe envoyer lettre|incoming envelope delivering mail email letter receive
📩|enveloppe fleche communication courriel courrier electronique mail envoi envoyer|envelope arrow communication down mail email letter
📤|boite envoi courriel courrier electronique mail envoyer fleche lettre|outbox tray box email letter mail sent
📥|boite reception courriel courrier electronique mail fleche lettre message|inbox tray box email letter mail receive
📦|colis boite livraison paquet|package box communication delivery parcel shipping
📫|boite lettres fermee drapeau leve courrier|closed mailbox raised flag communication mail postbox
📪|boite lettres fermee drapeau baisse courrier|closed mailbox lowered flag mail postbox
📬|boite lettres ouverte drapeau leve courrier|open mailbox raised flag mail postbox
📭|boite lettres ouverte drapeau baisse courrier|open mailbox lowered flag mail postbox
📮|boite lettres courrier poste|postbox mail mailbox
🗳️|urne electorale vote bulletin voter|ballot box
✏️|crayon papier gomme mine|pencil
✒️|stylo plume noir ecrire|black nib pen
🖋️|stylo plume ecrire|fountain pen
🖊️|stylo bille ecrire|pen ballpoint
🖌️|pinceau peinture|paintbrush painting
🖍️|crayon pastel rouge|crayon
📝|memo bloc notes crayon ecrire|memo communication media notes pencil
💼|porte documents accessoire bureau cartable|briefcase office
📁|dossier fichier repertoire|file folder
📂|dossier ouvert ouvrir repertoire|open file folder
🗂️|intercalaires classement classeur index intercalaire|card index dividers
📅|calendrier date|calendar date
📆|ephemeride agenda calendrier date planning|tear off calendar
🗒️|bloc notes spirale spirales cahier|spiral notepad note pad
🗓️|calendrier spirale bloc notes spirales|spiral calendar pad
📇|carnet adresses carte fiche index rolodex vintage|card index old rolodex school
📈|graphique hausse croissance donnees haut tendance|chart increasing data graph growth right trend
📉|graphique baisse bas chute donnees negatif tendance|chart decreasing data down downward graph negative
📊|graphiques barres donnees graphique|bar chart data graph
📋|porte bloc fournitures liste presse papiers|clipboard do list notes
📌|punaise fournitures|pushpin collage pin
📍|epingle carte emplacement fournitures punaise ronde|round pushpin location map pin
📎|trombone fournitures|paperclip
🖇️|trombones fournitures|linked paperclips link paperclip
📏|regle fournitures mathematiques plate|straight ruler angle edge math straightedge
📐|equerre fournitures mathematiques|triangular ruler angle math rule set slide
✂️|ciseaux couper decouper fournitures papier|scissors cut cutting paper tool
🗃️|boite dossiers classeur dossier|card file box
🗄️|meuble dossiers classement classer classeur dossier|file cabinet filing paper
🗑️|corbeille papiers poubelle|wastebasket can garbage trash waste
🔒|cadenas ferme prive verrouiller verrouille|locked closed lock private
🔓|cadenas ouvert deverrouiller ouvrir|unlocked cracked lock open unlock
🔏|cadenas ferme stylo plume confidentiel prive verrouille|locked pen ink lock nib privacy
🔐|cadenas ferme cle prive securise verrouille|locked key bike closed lock secure
🔑|cle mot passe ouvrir serrure|key keys lock major password unlock
🗝️|cle ancienne fermer indice serrure verrouiller|old key clue lock
🔨|marteau outil reparer travaux|hammer home improvement repairs tool
🪓|hache bois bucheron fendre hachette|axe ax chop hatchet split wood
⛏️|pioche mine outil|pick hammer mining tool
⚒️|marteau pioche burin outil outils|hammer pick tool
🛠️|marteau cle molette outil outils|hammer wrench spanner tool
🗡️|dague arme couteau poignard|dagger knife weapon
⚔️|epees croisees arme armes|crossed swords weapon
💣|bombe bd bande dessinee boum danger dessin explosion|bomb boom comic dangerous explosion hot
🪃|boomerang aborigene australie jeu outil retour repercussion|boomerang rebound repercussion weapon
🏹|arc fleche sagittaire archer astrologie horoscope sport tir zodiaque|bow arrow sagittarius archer archery tool weapon
🛡️|bouclier arme|shield weapon
🪚|scie bois outil egoine scier|carpentry saw carpenter cut lumber tool trim
🔧|cle molette outil travaux|wrench home improvement spanner tool
🪛|tournevis outil outillage vis|screwdriver flathead handy screw tool
🔩|vis ecrou boulon outil travaux|nut bolt home improvement tool
⚙️|roue dentee engrenage outil|gear cog cogwheel tool
🗜️|serre joint compresser comprimer outil joints|clamp compress tool vice
⚖️|balance poids astrologie horoscope justice zodiaque|balance scale libra justice scales tool weight
🦯|canne blanche accessibilite aveugle deficient visuel malvoyant|white cane accessibility blind probing
🔗|chainons chaine maillons mousqueton|link links
⛓️|chaines chaine|chains chain
🪝|crochet accrocher appater attraper capitaine ferrer hamecon hameconner|hook catch crook curve ensnare point selling
🧰|boite outils caisse coffre mecanique mecano outil|toolbox box chest mechanic red tool
🧲|aimant aimanter attirer attraction fer cheval magnet magnetique positif|magnet attraction horseshoe magnetic negative positive shape
🪜|echelle ascension barreau escabeau grimper monter echelon|ladder climb rung step
⚗️|alambic chimie outil|alembic chemistry tool
🧪|tube essai chimie chimiste experience experimentation labo laboratoire reaction|test tube chemist chemistry experiment lab science
🧫|boite petri bacterie bacteriologie biologie biologiste culture labo laboratoire|petri dish bacteria biologist biology culture lab
🧬|adn biologie biologiste gene genetique science vie evolution|dna biologist evolution gene genetics life
🔬|microscope experience laboratoire outil science|microscope experiment lab science tool
🔭|telescope astronomie espace outil planetes science|telescope contact extraterrestrial science tool
📡|antenne satellite parabolique parabole science|satellite antenna aliens contact dish science
💉|seringue aiguille docteur malade medecine piqure vaccin vaccination|syringe doctor flu medicine needle shot sick
🩸|goutte sang don menstruation menstruations medecine regles|drop blood bleed donation injury medicine menstruation
💊|pilule docteur gelule malade medecine medicament vitamines|pill doctor drugs medicated medicine pills sick
🩹|sparadrap bandage bobo medecine pansement premiers secours|adhesive bandage
🩺|stethoscope ur diagnostic docteur medecin medecine poumons|stethoscope doctor heart medicine
🚪|porte placard entree|door back closet front
🛗|ascenseur accessibilite descente monte charge personnes montee|elevator accessibility hoist lift
🪞|miroir beaute glace image maquillage psyche reflet|mirror makeup reflection reflector speculum
🪟|fenetre air frais cadre carreaux ouverture transparent vitre vue|window air frame fresh opening transparent view
🛏️|lit dormir hotel|bed hotel sleep
🛋️|canape lampe|couch lamp hotel
🪑|chaise assis siege|chair seat sit
🚽|toilettes wc cabinets|toilet bathroom
🪠|ventouse bouche deboucheur degorgement outil plombier succion toilettes|plunger cup force plumber poop suction toilet
🚿|douche eau pommeau|shower water
🛁|baignoire bain mousse|bathtub bath
🪤|tapette souris appat apat fromage leurre piege rat|mouse trap bait cheese lure mousetrap snare
🪒|rasoir coupant lame raser tranchant|razor sharp shave
🧴|bouteille lotion apres shampoing creme hydratante pour corps solaire|lotion bottle moisturizer shampoo sunscreen
🧷|epingle surete couche imperdable lange punk rock nourrice|safety pin diaper punk rock
🧹|balai balais balayage menage nettoie nettoyage nettoyer nettoye sorciere|broom cleaning sweeping witch
🧺|panier agriculture cueillette lessive linge pique nique|basket farming laundry picnic
🧻|rouleau papier essuie tout hygienique toilette pq|roll paper toilet towels
🪣|seau conteneur plage|bucket cask pail vat
🧼|savon bain bulles lavage laver me lave mousse pain|soap bar bathing clean cleaning lather soapdish
🪥|brosse dents brosser dentaire hygiene laver salle bain|toothbrush bathroom brush clean dental hygiene teeth
🧽|eponge absorbante absorbe laver nettoyage nettoyer poreuse savonner|sponge absorbing cleaning porous soak
🧯|extincteur chaud feu fire incendie eteindre|fire extinguisher extinguish quench
🛒|chariot caddie courses panier shopping supermarche|shopping cart trolley
🚬|cigarette allumee fumer fumeur signe|cigarette smoking
⚰️|cercueil enterrement mort obseques vampire|coffin dead death vampire
🪦|pierre tombale rip cimetiere enterrement funerailles mort memorial stele|headstone cemetery dead grave graveyard memorial rip
⚱️|urne funeraire cendres mort obseques|funeral urn ashes death
🧿|mauvais il amulette oeil bleu nazar boncuk nazarboncuk perle|nazar amulet bead blue charm evil eye
🗿|moai monolithe statue voyage ile paques|moai face moyai statue stoneface travel
🪧|pancarte affiche greve manifestation panneau protestation signe ecriteau|placard card demonstration notice picket plaque protest`,
  ],
  [
    "Symboles",
    `🏧|distributeur billets argent banque dab automatiques guichet automatique retrait|atm sign automated bank cash money teller
🚮|icone poubelle corbeille dechets jeter|litter bin sign litterbin
🚰|eau potable robinet|potable water drinking
♿|symbole acces handicapes fauteuil roulant mobilite reduite|wheelchair symbol access handicap
🚹|symbole toilettes hommes wc homme|men room wc bathroom lavatory man restroom
🚺|symbole toilettes femmes wc femme|women room wc bathroom lavatory restroom toilet
🚻|panneau toilettes wc|restroom wc bathroom lavatory toilet
🚼|symbole bebe espace change|baby symbol changing
🚾|wc toilettes|water closet wc bathroom lavatory restroom toilet
🛂|controle passeports passeport|passport control
🛃|douane douanes|customs packing
🛄|retrait bagages arrivee avion aeroport valise voyage|baggage claim arrived bags case checked journey
🛅|consigne bagages casier cle valise|left luggage baggage case locker
⚠️|symbole avertissement attention|warning caution
🚸|traversee enfants circulation pietons ecole|children crossing child pedestrian traffic
⛔|sens interdit circulation entree interdite interdiction non panneau|no entry do fail forbidden not pass
🚫|symbole interdiction entree interdite interdit|prohibited entry forbidden no not smoke
🚳|velos interdits bicyclette interdiction interdit velo|no bicycles bicycle bike forbidden not prohibited
🚭|interdiction fumer cigarette barree interdit|no smoking forbidden not prohibited smoke
🚯|depot ordures interdit dechets interdiction ne pas jeter|no littering forbidden litter not prohibited
🚱|eau non potable imbuvable interdiction interdit ne pas boire|non potable water dry drinking prohibited
🚷|interdit pietons interdiction|no pedestrians forbidden not pedestrian prohibited
📵|telephones portables interdits interdiction interdit portable telephone|no mobile phones cell forbidden not phone
🔞|18 ans plus dix huit interdiction interdit mineurs moins|no one under eighteen 18 age forbidden
☢️|radioactif radioactivite symbole|radioactive sign
☣️|danger biologique symbole|biohazard sign
⬆️|fleche haut direction nord sens|up arrow cardinal direction north
↗️|fleche haut droite direction nord est sens|up right arrow direction intercardinal northeast
➡️|fleche droite direction est sens|right arrow cardinal direction east
↘️|fleche bas droite direction sens sud est|down right arrow direction intercardinal southeast
⬇️|fleche bas direction sens sud|down arrow cardinal direction south
↙️|fleche bas gauche direction sens sud ouest|down left arrow direction intercardinal southwest
⬅️|fleche gauche direction ouest sens|left arrow cardinal direction west
↖️|fleche haut gauche direction nord ouest sens|up left arrow direction intercardinal northwest
↕️|fleche haut bas deux sens|up down arrow
↔️|fleche gauche droite|left right arrow
↩️|fleche courbe gauche|right arrow curving left
↪️|fleche courbe droite|left arrow curving right
⤴️|fleche courbe haut vers droite|right arrow curving up
⤵️|fleche courbe bas|right arrow curving down
🔃|fleches sens horaire actualiser fleche aiguilles montre symbole recharger|clockwise vertical arrows arrow refresh reload
🔄|fleches sens antihoraire actualiser fleche retour contraire aiguilles montre|counterclockwise arrows button again anticlockwise arrow deja
🔙|fleche retour vers gauche|back arrow
🔚|fleche fin vers gauche|end arrow
🔛|fleche active droite gauche deux sens|arrow mark
🔜|fleche bientot|soon arrow brb omw
🔝|fleche haut vers|top arrow homie up
🛐|lieu culte prier religion|place worship pray religion
⚛️|symbole atome athee|atom symbol atheist
🕉️|om hindou religion|om hindu religion
✡️|etoile david juif judaisme juive religion|star david jew jewish judaism religion
☸️|roue dharma bouddhisme bouddhiste religion|wheel dharma buddhist religion
☯️|yin yang complementaire religion tao taoisme|yin yang difficult lives religion tao taoist
✝️|croix latine chretien chretienne religion|latin cross christian christ religion
☦️|croix orthodoxe chretien chretienne religion|orthodox cross christian religion
☪️|lune etoile islam musulman musulmane ramadan religion|star crescent muslim islam ramadan religion
☮️|symbole paix amour peace love|peace symbol healing peaceful
🕎|chandelier sept branches hanoucca hanoukka candelabre judaisme juif juive|menorah candelabrum candlestick hanukkah jewish judaism religion
🔯|etoile branches chance judaisme juif juive|dotted six pointed star fortune jewish judaism
♈|belier zodiaque astrologie horoscope|aries horoscope ram zodiac
♉|taureau astrologie horoscope zodiaque|taurus bull horoscope ox zodiac
♊|gemeaux astrologie horoscope zodiaque|gemini horoscope twins zodiac
♋|cancer astrologie crabe horoscope zodiaque|cancer crab horoscope zodiac
♌|lion astrologie horoscope zodiaque|leo horoscope lion zodiac
♍|vierge astrologie horoscope zodiaque|virgo horoscope zodiac
♎|balance astrologie horoscope justice zodiaque|libra balance horoscope justice scales zodiac
♏|scorpion zodiaque astrologie horoscope|scorpio scorpius horoscope scorpion zodiac
♐|sagittaire astrologie horoscope zodiaque|sagittarius archer horoscope zodiac
♑|capricorne astrologie chevre horoscope zodiaque|capricorn goat horoscope zodiac
♒|verseau astrologie eau horoscope zodiaque|aquarius bearer horoscope water zodiac
♓|poissons astrologie horoscope zodiaque|pisces fish horoscope zodiac
⛎|serpentaire ophiuchus serpent zodiaque|ophiuchus bearer serpent snake zodiac
🔀|bouton lecture aleatoire fleche fleches croisees|shuffle tracks button arrow crossed
🔁|bouton repetition repeter fleche fleches cercle sens aiguilles montre|repeat button arrow clockwise
🔂|bouton repetition piste fleche fleches cercle repeter fois sens|repeat single button arrow clockwise once
▶️|bouton lecture droite fleche lire triangle|play button arrow right triangle
⏩|bouton avance rapide double fleche|fast forward button arrow double
⏭️|bouton piste suivante suivant double fleche scene triangle|next track button arrow scene triangle
⏯️|bouton lecture pause fleche triangle|play or pause button arrow right triangle
◀️|bouton retour fleche gauche triangle|reverse button arrow left triangle
⏪|bouton retour rapide double fleche|fast reverse button arrow double rewind
⏮️|bouton piste precedente precedent fleche scene triangle|last track button arrow previous scene triangle
🔼|petit triangle haut bouton fleche|upwards button arrow red up
⏫|double fleche vers haut rapide|fast up button arrow double
🔽|petit triangle bas bouton fleche|downwards button arrow down red
⏬|double fleche vers bas rapide|fast down button arrow double
⏸️|bouton pause|pause button bar double vertical
⏹️|bouton stop carre|stop button square
⏺️|bouton enregistrer cercle enregistrement point blanc|record button circle
⏏️|bouton ejecter|eject button
🎦|cinema camera film|cinema camera film movie
🔅|luminosite faible brillance lumiere soleil|dim button brightness low
🔆|luminosite elevee brillance lumiere soleil|bright button brightness light
📶|barres reseau communication couverture portable reception telephone|antenna bars bar cell communication mobile phone
📳|mode vibreur communication portable telephone|vibration mode cell communication mobile phone telephone
📴|telephone eteint portable eteindre|mobile phone off cell telephone
♀️|symbole femme|female sign woman
♂️|symbole homme|male sign man
⚧️|symbole communaute transgenre|transgender symbol
✖️|signe multiplier annuler croix noire multiplication non|multiply cancel multiplication sign
➕|plus addition ajouter arithmetique mathematiques signe somme|plus
➖|moins arithmetique mathematiques signe soustraction soustraire|minus heavy math sign
➗|signe diviser algebre division math mathematique mathematiques|divide division heavy math sign
♾️|infini illimite universel eternite|infinity forever unbounded universal
‼️|double point exclamation ponctuation surprise|double exclamation mark bangbang punctuation
⁉️|points exclamation interrogation point ponctuation question surprise|exclamation question mark interrobang punctuation
❓|point interrogation rouge ponctuation question|red question mark punctuation
❔|point interrogation blanc ponctuation question|white question mark outlined punctuation
❕|point exclamation blanc ponctuation surprise|white exclamation mark bang outlined punctuation
❗|point exclamation rouge ponctuation|red exclamation mark bang punctuation
〰️|ligne ondulee ponctuation tiret trait union ondule vague|wavy dash punctuation
💱|conversion devise argent banque change|currency exchange bank money
💲|symbole dollar argent devise especes payer|heavy dollar sign billion cash charge currency
⚕️|caducee esculape docteur medecine personnel|medical symbol aesculapius medicine staff
♻️|symbole recyclage|recycling symbol recycle
⚜️|fleur lys blason lis reine roi royaute francaise|fleur lis knights
🔱|trident poseidon ancre bateau fourche mer|trident emblem anchor poseidon ship tool
📛|badge nominatif nom|name badge
🔰|symbole japonais debutant chevron jaune vert|japanese symbol for beginner chevron green leaf
⭕|cercle rouge anneau gros|hollow red circle heavy large
✅|bouton coche ok carre blanche marque oui selection termine|check mark button checked checkmark complete completed
☑️|case cochee ok bouton carre coche oui selection termine|check box ballot checked done off tick
✔️|coche ok noire oui selection termine voila|check mark checked checkmark done heavy tick
❌|croix annuler rouge multiplication multiplier|cross mark cancel multiplication multiply
❎|bouton croix multiplier vert|cross mark button multiplication multiply square
➰|boucle bouclette|curly loop curl
➿|double boucle|double curly loop curl
〽️|alternance symbole|part alternation mark
✳️|asterisque huit branches asterique etoile|eight spoked asterisk
✴️|etoile huit branches asterisque|eight pointed star
❇️|eclat briller scintiller etinceler etincelle|sparkle
©️|symbole copyright droits auteur propriete intellectuelle|copyright
®️|marque deposee commerciale|registered
™️|marque commerciale deposee tm|trade mark tm trademark
#️⃣|touches|keycap
*️⃣|touches|keycap
0️⃣|touches zero|keycap zero
1️⃣|touches|keycap one
2️⃣|touches deux|keycap two
3️⃣|touches trois|keycap three
4️⃣|touches quatre|keycap four
5️⃣|touches cinq|keycap five
6️⃣|touches six|keycap six
7️⃣|touches sept|keycap seven
8️⃣|touches huit|keycap eight
9️⃣|touches neuf|keycap nine
🔟|touches 10|keycap 10
🔠|majuscules abcd alphabet latin lettres latines saisie|input latin uppercase abcd letters
🔡|minuscules abcd alphabet latin lettre lettres latines saisie|input latin lowercase abcd letters
🔢|saisie chiffres 1234|input numbers 1234
🔣|saisie symboles|input symbols
🔤|alphabet latin abc lettres saisie|input latin letters abc alphabet
🅰️|groupe sanguin|button blood type
🆎|groupe sanguin ab|ab button blood type
🅱️|groupe sanguin|button blood type
🆑|bouton effacer cl icone|cl button
🆒|bouton cool icone|cool button
🆓|bouton gratuit icone|free button
ℹ️|source informations guichet|information
🆔|bouton identifiant id icone|id button identity
Ⓜ️|encercle cercle|circled circle
🆕|bouton nouveau icone nouveaute|new button
🆖|bouton pas bien ng interdit mauvais|ng button
🅾️|groupe sanguin|button blood type
🆗|bouton ok icone|ok button okay
🅿️|bouton panneau parking|button parking
🆘|bouton sos secours icone aide|sos button help
🆙|bouton vers haut icone nouveaute nouveau up|up button mark
🆚|bouton vs contre icone versus|vs button versus
🈁|bouton ici japonais ideogramme katakana|japanese here button katakana
🈂️|bouton frais service japonais ideogramme katakana|japanese service charge button katakana
🈷️|bouton montant mensuel japonais ideogramme|japanese monthly amount button ideograph
🈶|bouton pas gratuit japonais ideogramme payant|japanese not free charge button ideograph
🈯|bouton reserve japonais ideogramme|japanese reserved button ideograph
🉐|bouton bonne affaire japonais ideogramme avantage|japanese bargain button ideograph
🈹|bouton reduction japonais ideogramme rabais|japanese discount button ideograph
🈚|bouton gratuit japonais ideogramme|japanese free charge button ideograph
🈲|bouton interdit japonais ideogramme|japanese prohibited button ideograph
🉑|bouton accepter japonais acceptable ideogramme|japanese acceptable button ideograph
🈸|bouton application japonais ideogramme appliquer|japanese application button ideograph
🈴|bouton note pour reussir japonais ideogramme passage|japanese passing grade button ideograph
🈳|bouton chambres disponibles japonais ideogramme vide|japanese vacancy button ideograph
㊗️|bouton felicitations japonais ideogramme|japanese congratulations button ideograph
㊙️|bouton secret japonais ideogramme|japanese secret button ideograph
🈺|bouton ouvert pour affaires japonais ideogramme|japanese open for business button ideograph
🈵|bouton complet japonais ideogramme plenitude|japanese no vacancy button ideograph
🔴|disque rouge cercle forme geometrique geometrie rond|red circle geometric
🟠|disque orange cercle forme geometrique geometrie rond|orange circle
🟡|disque jaune cercle forme geometrique geometrie rond|yellow circle
🟢|disque vert cercle forme geometrique geometrie rond|green circle
🔵|disque bleu cercle forme geometrique geometrie rond|blue circle geometric
🟣|disque violet cercle forme geometrique geometrie rond|purple circle
🟤|disque marron brun cercle forme geometrique geometrie rond|brown circle
⚫|disque noir cercle forme geometrique geometrie rond|black circle geometric
⚪|disque blanc cercle forme geometrique geometrie rond|white circle geometric
🟥|carre rouge forme geometrique geometrie|red square card penalty
🟧|carre orange forme geometrique geometrie|orange square
🟨|carre jaune forme geometrique geometrie|yellow square card penalty
🟩|carre vert forme geometrique geometrie|green square
🟦|carre bleu forme geometrique geometrie|blue square
🟪|carre violet forme geometrique geometrie|purple square
🟫|carre marron brun forme geometrique geometrie|brown square
⬛|grand carre noir forme geometrique geometrie|black large square geometric
⬜|grand carre blanc forme geometrie|white large square geometric
◼️|carre moyen noir forme geometrique geometrie|black medium square geometric
◻️|carre moyen blanc forme geometrique geometrie|white medium square geometric
◾|carre petit moyen noir forme geometrie|black medium small square geometric
◽|carre petit moyen blanc forme geometrie|white medium small square geometric
▪️|petit carre noir forme geometrique geometrie|black small square geometric
▫️|petit carre blanc forme geometrique geometrie|white small square geometric
🔶|grand losange orange forme geometrique geometrie|large orange diamond geometric
🔷|grand losange bleu forme geometrique orange geometrie|large blue diamond geometric
🔸|petit losange orange forme geometrique geometrie|small orange diamond geometric
🔹|petit losange bleu forme geometrique geometrie|small blue diamond geometric
🔺|triangle rouge pointant vers haut fleche forme geometrique geometrie|red triangle pointed up geometric
🔻|triangle rouge pointant vers bas fleche forme geometrie pointe|red triangle pointed down geometric
💠|diamant point bd bande dessinee dessin geometrie geometrique interieur|diamond dot comic geometric
🔘|bouton radio forme geometrie geometrique rond|radio button geometric
🔳|carre blanc bouton forme geometrie|white square button geometric outlined
🔲|carre noir bouton forme geometrie|black square button geometric
🏁|drapeau damier course automobile formule ligne arrivee sport vainqueur|chequered flag checkered finish flags game race
🚩|drapeau triangulaire rouge fanion golf|triangular flag construction golf post
🎌|drapeaux croises japonais|crossed flags japanese celebration cross
🏴|drapeau noir qui flotte vent|black flag waving
🏳️|drapeau blanc qui flotte vent|white flag waving
🏳️‍🌈|drapeau arc ciel lgbt|rainbow flag bisexual gay genderqueer glbt glbtq
🏳️‍⚧️|drapeau transgenre blanc bleu clair rose|transgender flag blue light pink white
🏴‍☠️|drapeau pirate pillage piller tresor|pirate flag jolly roger plunder treasure`,
  ],
];
