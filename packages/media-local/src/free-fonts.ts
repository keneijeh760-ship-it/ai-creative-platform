/** Made by `scripts/make-free-fonts.mjs` from the list of Fontsource. Only fonts that may be used in videos and in paid apps. Pure. */

export const FREE_FONT_KINDS = [
  { id: 's', label: 'Clean' },
  { id: 'f', label: 'Elegant' },
  { id: 'd', label: 'Title' },
  { id: 'h', label: 'Handwriting' },
  { id: 'm', label: 'Typewriter' },
] as const;
export type FreeFontKind = (typeof FREE_FONT_KINDS)[number]['id'];

export interface FreeFont {
  id: string;
  family: string;
  kind: FreeFontKind;
  /** 100 is thin, 400 is usual and 900 is the heaviest. */
  weights: number[];
}

/** Id, name, kind and weights in hundreds. */
const LIST = `0xproto|0xProto|m|47
26f-galaxy-hebrew|26F Galaxy Hebrew|s|123
26f-galaxy-sans|26F Galaxy Sans|s|123
40-yaks|40 Yaks|d|9
42dot-sans|42dot Sans|s|345678
aaram|Aaram|s|4
abeezee|ABeeZee|s|4
abel|Abel|s|4
abhaya-libre|Abhaya Libre|f|45678
aboreto|Aboreto|d|4
abril-fatface|Abril Fatface|d|4
absans|Absans|s|4
abstante|Abstante|d|5
abyssinica-sil|Abyssinica SIL|f|4
acari-sans|Acari Sans|s|3456789
acathist|Acathist|f|4
accent-mono|Accent Mono|m|123456789
achieve|Achieve|d|345678
aclonica|Aclonica|d|4
acme|Acme|d|4
actor|Actor|s|4
adamina|Adamina|f|4
adire|Adire|d|4
adlam-display|ADLaM Display|d|4
admiralty-mono|Admiralty Mono|m|4567
admiralty-mono-fullrange|Admiralty Mono Fullrange|m|123456789
admiralty-sans|Admiralty Sans|s|4567
admiralty-sans-fullrange|Admiralty Sans Fullrange|s|123456789
admiralty-serif|Admiralty Serif|f|4567
admiralty-serif-fullrange|Admiralty Serif Fullrange|f|123456789
admiralty-symbols|Admiralty Symbols|d|4567
advent-pro|Advent Pro|d|123456789
adwaita-mono|Adwaita Mono|m|47
adwaita-sans|Adwaita Sans|s|123456789
ae-sans|AE Sans|s|123456789
aerie|Aerie|d|9
aerie-nova|Aerie Nova|s|347
afacad|Afacad|s|4567
afacad-flux|Afacad Flux|s|123456789
agave|Agave|m|47
agbalumo|Agbalumo|d|4
agdasima|Agdasima|d|47
agrave-pro|Agrave Pro|h|1234567
agu-display|Agu Display|d|4
aguafina-script|Aguafina Script|d|4
ahmi-pixel|Ahmi Pixel|d|3467
ahmicode|AhmiCode|m|3467
ahmiprint|AhmiPrint|f|3467
aileron|Aileron|s|12346789
akatab|Akatab|s|456789
akaya-kanadaka|Akaya Kanadaka|d|4
akaya-telivigala|Akaya Telivigala|d|4
akronim|Akronim|d|4
akshar|Akshar|s|34567
akt|Akt|s|123456789
aladin|Aladin|d|4
alan-sans|Alan Sans|s|3456789
alata|Alata|s|4
alatsi|Alatsi|s|4
albert-sans|Albert Sans|s|123456789
aldone|Aldone|d|34568
aldot|Aldot|f|4
aldrich|Aldrich|d|4
alef|Alef|s|47
alegreya|Alegreya|f|456789
alegreya-sans|Alegreya Sans|s|1345789
alegreya-sans-sc|Alegreya Sans SC|s|1345789
alegreya-sc|Alegreya SC|f|45789
aleo|Aleo|f|123456789
alex-brush|Alex Brush|h|4
alexandria|Alexandria|s|123456789
alfa-slab-one|Alfa Slab One|d|4
alias-glyphic|Alias Glyphic|s|4
alias-glyphic-condensed|Alias Glyphic Condensed|s|4
alice|Alice|f|4
alien-block|Alien Block|d|4
alike|Alike|f|4
alike-angular|Alike Angular|d|4
alisia|Alisia|s|457
alkalami|Alkalami|f|4
alkatra|Alkatra|d|4567
all-pun-type|AllPunType|f|34679
allan|Allan|d|47
allerta|Allerta|s|4
allerta-stencil|Allerta Stencil|d|4
allison|Allison|d|4
allkin|Allkin|d|4
allo|Allo|s|123456789
allomono|allomono|m|47
allura|Allura|d|4
almanac|Almanac|f|4
almarai|Almarai|s|3478
almendra|Almendra|d|47
almendra-display|Almendra Display|d|4
almendra-sc|Almendra SC|d|4
altertable-sans-display|Altertable Sans Display|d|4
altertable-sans-text|Altertable Sans Text|s|34567
aluck-ultralegible|aluck Ultralegible|s|47
aluck-ultralegible-mono|aluck Ultralegible Mono|m|47
alumni-sans|Alumni Sans|d|123456789
alumni-sans-collegiate-one|Alumni Sans Collegiate One|d|4
alumni-sans-collegiate-one-sc|Alumni Sans Collegiate One SC|d|4
alumni-sans-inline-one|Alumni Sans Inline One|d|4
alumni-sans-pinstripe|Alumni Sans Pinstripe|d|4
alumni-sans-sc|Alumni Sans SC|d|123456789
alyamama|Alyamama|f|3456789
amarante|Amarante|d|4
amaranth|Amaranth|s|47
amarna|Amarna|s|1234567
amatic-sc|Amatic SC|d|47
amethysta|Amethysta|f|4
amiko|Amiko|s|467
amiri|Amiri|f|47
amiri-quran|Amiri Quran|f|4
amiri-tight|Amiri Tight|f|47
amiri-typewriter|Amiri Typewriter|m|47
amita|Amita|d|47
amstelvar|Amstelvar|f|123456789
anaheim|Anaheim|s|45678
anakron|ANAKRON|m|5
anansi|Anansi|d|345
ancizar-sans|Ancizar Sans|s|123456789
ancizar-serif|Ancizar Serif|f|3456789
andada|Andada|f|4
andada-pro|Andada Pro|f|45678
andika|Andika|s|47
andika-new-basic|Andika New Basic|s|47
anek-bangla|Anek Bangla|s|12345678
anek-devanagari|Anek Devanagari|s|12345678
anek-gujarati|Anek Gujarati|s|12345678
anek-gurmukhi|Anek Gurmukhi|s|12345678
anek-kannada|Anek Kannada|s|12345678
anek-latin|Anek Latin|s|12345678
anek-malayalam|Anek Malayalam|s|12345678
anek-odia|Anek Odia|s|12345678
anek-tamil|Anek Tamil|s|12345678
anek-telugu|Anek Telugu|s|12345678
angkor|Angkor|d|4
annalen|Annalen|s|123456789
annapurna-sil|Annapurna SIL|f|47
annie-use-your-telescope|Annie Use Your Telescope|h|4
annotation-mono|Annotation Mono|m|123456789
anomaly-mono|Anomaly Mono|m|4
anonymous-pro|Anonymous Pro|m|47
ans-mono|Ans Mono|m|4
ans-mono-scroll|Ans Mono Scroll|m|4
anta|Anta|s|4
anthony|Anthony|d|4
antic|Antic|s|4
antic-didone|Antic Didone|f|4
antic-slab|Antic Slab|f|4
anticva|Anticva|f|4
anton|Anton|d|4
anton-sc|Anton SC|d|4
antonio|Antonio|d|1234567
anuphan|Anuphan|s|1234567
anvil|Anvil|d|4
anybody|Anybody|d|123456789
aoboshi-one|Aoboshi One|f|4
aperture|Aperture|d|457
apfel-grotezk|Apfel Grotezk|s|4579
aporetic-sans|Aporetic Sans|s|47
aporetic-sans-mono|Aporetic Sans Mono|m|47
aporetic-serif|Aporetic Serif|f|47
aporetic-serif-mono|Aporetic Serif Mono|m|47
apsara|Apsara|d|4
ar-one-sans|AR One Sans|s|4567
araby-pixel|Araby Pixel|d|4
arad|Arad|s|12345678
arapey|Arapey|f|4
arboryx|Arboryx|f|47
arboryx-mono|Arboryx Mono|m|47
arbutus|Arbutus|d|4
arbutus-slab|Arbutus Slab|f|4
architects-daughter|Architects Daughter|h|4
architun|Architun|d|5
archivo|Archivo|s|123456789
archivo-black|Archivo Black|d|4
archivo-narrow|Archivo Narrow|s|4567
arclight|Arclight|d|34567
arcomp-mono|Arcomp_mono|m|4
are-you-serious|Are You Serious|d|4
arede-display|Arede Display|d|34567
arede-sans|Arede Sans|s|123456789
aref-ruqaa|Aref Ruqaa|f|47
aref-ruqaa-ink|Aref Ruqaa Ink|d|47
argentum-sans|Argentum Sans|s|123456789
arima|Arima|d|1234567
arima-madurai|Arima Madurai|d|12345789
arimo|Arimo|s|4567
arizonia|Arizonia|d|4
ark-pixel-10px-mono-ja|Ark Pixel 10px Mono ja|d|4
ark-pixel-10px-mono-latin|Ark Pixel 10px Mono latin|d|4
ark-pixel-10px-prop-ja|Ark Pixel 10px Prop ja|d|4
ark-pixel-10px-prop-latin|Ark Pixel 10px Prop latin|d|4
ark-pixel-12px-mono-ja|Ark Pixel 12px Mono ja|d|4
ark-pixel-12px-mono-latin|Ark Pixel 12px Mono latin|d|4
ark-pixel-12px-mono-zh-hans|Ark Pixel 12px Mono zh-Hans|d|4
ark-pixel-12px-mono-zh-hant|Ark Pixel 12px Mono zh-Hant|d|4
ark-pixel-12px-mono-zh-hk|Ark Pixel 12px Mono zh-HK|d|4
ark-pixel-12px-mono-zh-tw|Ark Pixel 12px Mono zh-TW|d|4
ark-pixel-12px-prop-ja|Ark Pixel 12px Prop ja|d|4
ark-pixel-12px-prop-latin|Ark Pixel 12px Prop latin|d|4
ark-pixel-12px-prop-zh-hans|Ark Pixel 12px Prop zh-Hans|d|4
ark-pixel-12px-prop-zh-hant|Ark Pixel 12px Prop zh-Hant|d|4
armata|Armata|s|4
arsenal|Arsenal|s|47
arsenal-sc|Arsenal SC|s|47
art-disco|Art Disco|d|4
artifika|Artifika|f|4
arvo|Arvo|f|47
arya|Arya|s|47
aryan-sans|Aryan Sans|s|34567
asanova|Asanova|d|47
asap|Asap|s|123456789
asap-condensed|Asap Condensed|s|23456789
asap-sharp|Asap Sharp|s|123456789
asar|Asar|f|4
asimovian|Asimovian|d|4
aspekta|Aspekta|s|123456789
asset|Asset|d|4
assistant|Assistant|s|2345678
asta-sans|Asta Sans|s|345678
astloch|Astloch|d|47
asul|Asul|d|47
athiti|Athiti|s|234567
atkinson-hyperlegible|Atkinson Hyperlegible|s|47
atkinson-hyperlegible-mono|Atkinson Hyperlegible Mono|s|2345678
atkinson-hyperlegible-next|Atkinson Hyperlegible Next|s|2345678
atma|Atma|d|34567
atomic-age|Atomic Age|d|4
aubrey|Aubrey|d|4
audiowide|Audiowide|d|4
autour-one|Autour One|d|4
auvyx-mono|Auvyx Mono|m|1234567
avara-variable|Avara Variable|f|123456789
average|Average|f|4
average-sans|Average Sans|s|4
averia-gruesa-libre|Averia Gruesa Libre|d|4
averia-libre|Averia Libre|d|347
averia-sans-libre|Averia Sans Libre|d|347
averia-serif-libre|Averia Serif Libre|d|347
axis-study-text|Axis Study Text|s|345678
azeret-mono|Azeret Mono|m|123456789
b612|B612|s|47
b612-mono|B612 Mono|m|47
babylonica|Babylonica|d|4
bacasime-antique|Bacasime Antique|f|4
backout|BackOut|d|5
bad|Bad|s|123456789
bad-script|Bad Script|h|4
badeen-display|Badeen Display|d|4
badkhat|Badkhat|h|123456789
badkhat-fanum|Badkhat FaNum|h|123456789
bagel-fat-one|Bagel Fat One|d|4
bagnard|Bagnard|f|4
bagnard-sans|Bagnard Sans|s|4
bahiana|Bahiana|d|4
bahianita|Bahianita|d|4
bai-jamjuree|Bai Jamjuree|s|234567
bai-lan|Bai Lan|d|4
bailleul-roman|Bailleul Roman|f|47
bakbak-one|Bakbak One|d|4
ballet|Ballet|d|4
baloo-2|Baloo 2|d|45678
baloo-bhai-2|Baloo Bhai 2|d|45678
baloo-bhaijaan-2|Baloo Bhaijaan 2|d|45678
baloo-bhaina-2|Baloo Bhaina 2|d|45678
baloo-chettan-2|Baloo Chettan 2|d|45678
baloo-da-2|Baloo Da 2|d|45678
baloo-paaji-2|Baloo Paaji 2|d|45678
baloo-tamma-2|Baloo Tamma 2|d|45678
baloo-tammudu-2|Baloo Tammudu 2|d|45678
baloo-thambi-2|Baloo Thambi 2|d|45678
balsamiq-sans|Balsamiq Sans|d|47
balthazar|Balthazar|f|4
bancroft|Bancroft|f|47
banga|Banga|s|2345678
bangers|Bangers|d|4
bangulmo|Bangulmo|d|7
banteay|Banteay|d|4
bantul-sans|Bantul Sans|s|345678
baocanmou-huiting|BaoCanMou HuiTing|h|4
baramtteok|Baramtteok|d|9
barlow|Barlow|s|123456789
barlow-condensed|Barlow Condensed|s|123456789
barlow-semi-condensed|Barlow Semi Condensed|s|123456789
barriecito|Barriecito|d|4
barrio|Barrio|d|4
barzel|Barzel|d|4
basement-grotesque|Basement Grotesque|s|8
basic|Basic|s|4
basileous-gothic-chamfer|Basileous Gothic Chamfer|d|47
basileous-gothic-textura|Basileous Gothic Textura|d|47
basileous-mono-chamfer|Basileous Mono Chamfer|m|47
basileous-mono-textura|Basileous Mono Textura|m|47
baskervville|Baskervville|f|4567
baskervville-sc|Baskervville SC|f|4567
basteleur|Basteleur|d|34
batang|Batang|f|4
batangche|BatangChe|f|4
battambang|Battambang|d|13479
batumi-sans|Batumi Sans|s|123456789
batumi-sans-rounded|Batumi Sans Rounded|s|123456789
baukunst-wien|Baukunst Wien|d|34
baumans|Baumans|d|4
bayon|Bayon|d|4
bbh-bartle|BBH Bartle|s|4
bbh-bogle|BBH Bogle|s|4
bbh-hegarty|BBH Hegarty|s|4
bbh-sans-bartle|BBH Sans Bartle|s|4
bbh-sans-bogle|BBH Sans Bogle|s|4
bbh-sans-hegarty|BBH Sans Hegarty|s|4
bdo-grotesk|BDO Grotesk|s|3456789
be-vietnam|Be Vietnam|s|1345678
be-vietnam-pro|Be Vietnam Pro|s|123456789
beaconhouse-nastaliq|Beaconhouse Nastaliq|f|4
beau-rivage|Beau Rivage|h|4
bebas-kai|Bebas Kai|d|4
bebas-neue|Bebas Neue|d|4
because-we-build|Because We Build|h|4
because-we-connect|Because We Connect|h|4
because-we-create|Because We Create|h|4
because-we-learn|Because We Learn|h|4
because-we-mentor|Because We Mentor|h|4
because-we-organize|Because We Organize|h|4
bedford|Bedford|d|4
beiruti|Beiruti|s|23456789
belanosima|Belanosima|d|467
belgrano|Belgrano|f|4
bellefair|Bellefair|f|4
belleza|Belleza|s|4
bellota|Bellota|d|347
bellota-text|Bellota Text|d|347
benchnine|BenchNine|s|347
benne|Benne|f|4
bentham|Bentham|f|4
beon|Beon|d|4
beowulfot|BeowulfOT|h|5
bergoom|Bergoom|s|467
berkshire-swash|Berkshire Swash|d|4
besley|Besley|f|456789
betania-patmos|Betania Patmos|h|4
betania-patmos-gdl|Betania Patmos GDL|h|4
betania-patmos-guide-line|Betania Patmos Guide Line|d|4
betania-patmos-in|Betania Patmos In|h|4
betania-patmos-in-gdl|Betania Patmos In GDL|h|4
beth-ellen|Beth Ellen|h|4
bevan|Bevan|d|4
bezovka|Bezovka|s|4567
bhavuka|Bhavuka|d|4
bhutuka-expanded-one|BhuTuka Expanded One|d|4
big-shoulders|Big Shoulders|d|123456789
big-shoulders-display|Big Shoulders Display|d|123456789
big-shoulders-display-sc|Big Shoulders Display SC|d|123456789
big-shoulders-inline|Big Shoulders Inline|d|123456789
big-shoulders-inline-display|Big Shoulders Inline Display|d|123456789
big-shoulders-inline-display-sc|Big Shoulders Inline Display SC|d|123456789
big-shoulders-inline-text|Big Shoulders Inline Text|d|123456789
big-shoulders-inline-text-sc|Big Shoulders Inline Text SC|d|123456789
big-shoulders-stencil|Big Shoulders Stencil|d|123456789
big-shoulders-stencil-display|Big Shoulders Stencil Display|d|123456789
big-shoulders-stencil-display-sc|Big Shoulders Stencil Display SC|d|123456789
big-shoulders-stencil-text|Big Shoulders Stencil Text|d|123456789
big-shoulders-stencil-text-sc|Big Shoulders Stencil Text SC|d|123456789
big-shoulders-text|Big Shoulders Text|d|123456789
big-shoulders-text-sc|Big Shoulders Text SC|d|123456789
bigelow-rules|Bigelow Rules|d|4
bigshot-one|Bigshot One|d|4
bilbo|Bilbo|h|4
bilbo-swash-caps|Bilbo Swash Caps|h|4
biorhyme|BioRhyme|f|2345678
biorhyme-expanded|BioRhyme Expanded|d|23478
birthstone|Birthstone|d|4
birthstone-bounce|Birthstone Bounce|d|45
biryani|Biryani|s|2346789
bit-bit|Bit Bit|d|4
bitcount|Bitcount|d|123456789
bitcount-grid-double|Bitcount Grid Double|d|123456789
bitcount-grid-double-ink|Bitcount Grid Double Ink|d|123456789
bitcount-grid-single|Bitcount Grid Single|d|123456789
bitcount-grid-single-ink|Bitcount Grid Single Ink|d|123456789
bitcount-ink|Bitcount Ink|d|123456789
bitcount-prop-double|Bitcount Prop Double|d|123456789
bitcount-prop-double-ink|Bitcount Prop Double Ink|d|123456789
bitcount-prop-single|Bitcount Prop Single|d|123456789
bitcount-prop-single-ink|Bitcount Prop Single Ink|d|123456789
bitcount-single|Bitcount Single|d|123456789
bitcount-single-ink|Bitcount Single Ink|d|123456789
bitfolk-pixel|Bitfolk Pixel|d|4
bitter|Bitter|f|123456789
biz-udgothic|BIZ UDGothic|s|47
biz-udmincho|BIZ UDMincho|f|47
biz-udpgothic|BIZ UDPGothic|s|47
biz-udpmincho|BIZ UDPMincho|f|47
bj-cree|BJ Cree|f|4567
bjcree|BJCree|f|4567
black-and-white-picture|Black And White Picture|d|4
black-han-sans|Black Han Sans|d|4
black-ops-one|Black Ops One|d|4
blackout-midnight|Blackout Midnight|d|4
blackout-sunrise|Blackout Sunrise|d|4
blackout-two-am|Blackout Two AM|d|4
blade-rounded|Blade rounded|d|6
blaka|Blaka|d|4
blaka-hollow|Blaka Hollow|d|4
blaka-ink|Blaka Ink|d|4
blinker|Blinker|s|12346789
blue-ocean|Blue Ocean|f|456789
blumen-sans|BLUMEN Sans|s|4
blumen-sans-display|BLUMEN Sans Display|s|4
blumen-sans-display-narrow|BLUMEN Sans Display Narrow|s|4
blumen-sans-narrow|BLUMEN Sans Narrow|s|4
bluu-next|Bluu Next|f|7
bodoni-moda|Bodoni Moda|f|456789
bodoni-moda-sc|Bodoni Moda SC|f|456789
boeticher|Boeticher|d|4
bokor|Bokor|d|4
boldonse|Boldonse|d|4
bona-nova|Bona Nova|f|47
bona-nova-sc|Bona Nova SC|f|47
bonbon|Bonbon|d|4
bonheur-royale|Bonheur Royale|d|4
boogaloo|Boogaloo|d|4
boon|Boon|s|34567
boonbaan|BoonBaan|s|47
boonjot|BoonJot|h|4
boontook|BoonTook|d|4
boontook-mon|BoonTook Mon|d|4
borel|Borel|h|4
borges|Borges|d|4
bowlby-one|Bowlby One|d|4
bowlby-one-sc|Bowlby One SC|d|4
bpmf-huninn|Bpmf Huninn|s|4
bpmf-iansui|Bpmf Iansui|h|4
bpmf-zihi-kai-std|Bpmf Zihi Kai Std|s|4
braah-one|Braah One|d|4
brandswot-modular|BRANDSWOT Modular|d|3456789
brass-mono|Brass Mono|m|47
brass-mono-code|Brass Mono Code|m|47
brawler|Brawler|f|47
breadot|Breadot|d|4567
bree-serif|Bree Serif|f|4
brickstone|Brickstone|s|12345678
bricolage-grotesque|Bricolage Grotesque|d|2345678
briem-hand|Briem Hand|h|123456789
bruno-ace|Bruno Ace|d|4
bruno-ace-sc|Bruno Ace SC|d|4
brygada-1918|Brygada 1918|f|4567
bubble-sans|Bubble Sans|h|4
bubblegum-sans|Bubblegum Sans|d|4
bubbler-one|Bubbler One|s|4
buda|Buda|d|3
buena-mono|Buena Mono|m|12345678
buenard|Buenard|f|4567
bungee|Bungee|d|4
bungee-color|Bungee Color|d|4
bungee-hairline|Bungee Hairline|d|4
bungee-inline|Bungee Inline|d|4
bungee-outline|Bungee Outline|d|4
bungee-shade|Bungee Shade|d|4
bungee-spice|Bungee Spice|d|4
bungee-tint|Bungee Tint|d|4
butcherman|Butcherman|d|4
butterfly-kids|Butterfly Kids|d|4
bytesized|Bytesized|s|4
c1510-mono|C1510 Mono|m|47
caacupe-one|Caacupe One|d|4
cabin|Cabin|s|4567
cabin-condensed|Cabin Condensed|s|4567
cabin-sketch|Cabin Sketch|d|47
cactus-classical-serif|Cactus Classical Serif|f|4
caesar-dressing|Caesar Dressing|d|4
cagliostro|Cagliostro|s|4
cairo|Cairo|s|23456789
cairo-play|Cairo Play|s|23456789
cal-sans|Cal Sans|s|4567
cal-sans-flex|Cal Sans Flex|s|4567
cal-sans-text-ui|Cal Sans Text UI|s|4567
caladea|Caladea|f|47
california-gothic|California Gothic|d|4
calistoga|Calistoga|d|4
calligraffitti|Calligraffitti|h|4
calvi|Calvi|f|34
calvi-book|Calvi Book|f|47
cambay|Cambay|s|47
cambo|Cambo|f|4
candal|Candal|s|4
cantarell|Cantarell|s|47
cantata-one|Cantata One|f|4
cantique|Cantique|d|4
cantora-one|Cantora One|s|4
caprasimo|Caprasimo|d|4
capriola|Capriola|s|34567
caramel|Caramel|h|4
carattere|Carattere|h|4
cardboard-colin|Cardboard Colin|h|347
cardo|Cardo|f|47
carlito|Carlito|s|47
carme|Carme|s|4
carrois-gothic|Carrois Gothic|s|4
carrois-gothic-sc|Carrois Gothic SC|s|4
carter-one|Carter One|d|4
casbas-mono|Casbas Mono|m|12345678
cascadia-code|Cascadia Code|s|234567
cascadia-mono|Cascadia Mono|s|234567
castoro|Castoro|f|4567
castoro-titling|Castoro Titling|d|4
catamaran|Catamaran|s|123456789
cau|Cau|f|23456789
cau-comfort|Cau Comfort|f|23456789
caudex|Caudex|d|47
cause|Cause|h|123456789
caveat|Caveat|h|4567
caveat-brush|Caveat Brush|h|4
cedarville-cursive|Cedarville Cursive|h|4
cef-fonts-cjk|CEF Fonts CJK|h|4
cef-fonts-cjk-mono|CEF Fonts CJK Mono|m|4
cerne|Cerne|h|4
ceviche-one|Ceviche One|d|4
chakra-petch|Chakra Petch|d|34567
changa|Changa|d|2345678
changa-one|Changa One|d|4
changbandiansong-12|ChangBanDianSong 12|d|4
changbandiansong-16-sc|ChangBanDianSong 16 SC|d|4
changbandiansong-16-tc|ChangBanDianSong 16 TC|d|4
chango|Chango|d|4
charis|Charis|f|4567
charis-sil|Charis SIL|f|47
charm|Charm|h|47
charmonman|Charmonman|h|47
chathura|Chathura|s|13478
chau-philomene-one|Chau Philomene One|s|4
cheerlights-pixel|CheerLights Pixel|d|4
cheerlights-pixel-led|CheerLights Pixel LED|d|4
chela-one|Chela One|d|4
chelsea-market|Chelsea Market|d|4
cheltenham-classic|Cheltenham Classic|f|457
cherish|Cherish|h|4
cherry-bomb-one|Cherry Bomb One|d|4
cherry-cream-soda|Cherry Cream Soda|d|4
cherry-swash|Cherry Swash|d|47
chess-mono-fen|Chess Mono FEN|m|4
chess-mono-pgn|Chess Mono PGN|m|4
chewy|Chewy|d|4
chicle|Chicle|d|4
chilanka|Chilanka|h|4
child-fun-sans|Child Fun Sans|d|4
chill-reunion|Chill Reunion|d|5
chill-zhuo-kai|ChillZhuoKai|f|4
chiron-goround-tc|Chiron GoRound TC|s|23456789
chiron-hei-hk|Chiron Hei HK|s|23456789
chiron-sung-hk|Chiron Sung HK|f|23456789
chivo|Chivo|s|123456789
chivo-mono|Chivo Mono|m|123456789
chocolate-classical-sans|Chocolate Classical Sans|s|4
chokokutai|Chokokutai|d|4
chomsky|Chomsky|d|4
chonburi|Chonburi|d|4
chunk-five|Chunk Five|d|8
cinzel|Cinzel|f|456789
cinzel-decorative|Cinzel Decorative|d|479
cinzel-mk|Cinzel MK|f|456789
cissanthemos|Cissanthemos|h|5
clarity-city|Clarity City|s|123456789
clear-sans|Clear Sans|s|13457
clicker-script|Clicker Script|h|4
climate-crisis|Climate Crisis|d|4
cmu-bright|CMU Bright|s|567
cmu-classical-serif|CMU Classical Serif|f|5
cmu-concrete|CMU Concrete|f|57
cmu-sans-serif|CMU Sans Serif|s|57
cmu-sans-serif-demi-condensed|CMU Sans Serif Demi Condensed|s|6
cmu-serif|CMU Serif|f|57
cmu-serif-upright-italic|CMU Serif Upright Italic|f|5
cmu-typewriter-text|CMU Typewriter Text|m|257
cmu-typewriter-text-variable-width|CMU Typewriter Text Variable Width|f|5
cocart-mono|CoCart Mono|m|123456789
cocart-mono-masked|CoCart Mono Masked|m|123456789
coconat|Coconat|d|469
coda|Coda|d|48
coda-caption|Coda Caption|s|8
coddy-round|Coddy Round|d|45678
codystar|Codystar|d|34
coiny|Coiny|d|4
cokova-pro-display|Cokova Pro Display|d|4
colines|Colines|f|47
combo|Combo|d|4
comfortaa|Comfortaa|d|34567
comforter|Comforter|d|4
comforter-brush|Comforter Brush|d|4
comic-mono|Comic Mono|m|47
comic-neue|Comic Neue|h|347
comic-relief|Comic Relief|d|47
coming-soon|Coming Soon|h|4
comme|Comme|s|123456789
commissioner|Commissioner|s|123456789
commit-mono|Commit Mono|m|234567
compass|Compass|s|47
concert-one|Concert One|d|4
condiment|Condiment|d|4
confu|Confu|d|47
connery-scotch|Connery Scotch|f|3456789
contrail-one|Contrail One|d|4
convergence|Convergence|s|4
cookie|Cookie|d|4
cooper|Cooper*|f|456789
cooper-hewitt|Cooper Hewitt|s|1345678
copperriver-sans|CopperRiver Sans|s|4567
copse|Copse|f|4
coral-pixels|Coral Pixels|d|4
corben|Corben|d|47
corinthia|Corinthia|d|47
cormorant|Cormorant|f|34567
cormorant-garamond|Cormorant Garamond|f|34567
cormorant-infant|Cormorant Infant|f|34567
cormorant-sc|Cormorant SC|f|34567
cormorant-unicase|Cormorant Unicase|f|34567
cormorant-upright|Cormorant Upright|f|34567
cortado-sans|Cortado Sans|s|34567
cossette-texte|Cossette Texte|s|47
cossette-titre|Cossette Titre|s|47
cotham-sans|Cotham Sans|s|4
cough-mono|Cough Mono|m|5
couple-oa-note-8105|Couple OA Note 8105|h|4
couple-oa-todo|Couple OA Todo|h|4
courgette|Courgette|d|4
courier-prime|Courier Prime|m|47
cousine|Cousine|m|47
coustard|Coustard|f|49
covered-by-your-grace|Covered By Your Grace|h|4
cozunurluk|Cozunurluk|d|4
crafty-girls|Crafty Girls|h|4
creepster|Creepster|d|4
creepster-caps|Creepster Caps|d|4
crete-round|Crete Round|f|4
crimson-pro|Crimson Pro|f|23456789
crimson-pro-cyr|Crimson Pro Cyr|f|48
crimson-pro-signum|Crimson Pro Signum|f|23456789
crimson-text|Crimson Text|f|467
croissant-one|Croissant One|d|4
crooli-sans|Crooli Sans|s|123456789
crosspath-hand|Crosspath Hand|d|4
crushed|Crushed|d|4
crystal-traced|Crystal Traced|d|1234
csu-avva-shenouda|CSU Avva Shenouda|f|4
cubuk|Cubuk|d|4
cuprite|Cuprite|s|47
cuprum|Cuprum|s|4567
curto-serif|Curto Serif|f|4567
cute-font|Cute Font|d|4
cutenote|CuteNote|h|47
cutive|Cutive|d|4
cutive-mono|Cutive Mono|m|4
czarin|Czarin|d|5
d2coding|D2Coding|m|47
d2coding-ligature|D2Coding ligature|m|47
dabir|Dabir|f|34567
daenggi|Daenggi|d|7
dai-banna-sil|Dai Banna SIL|f|34567
dakkhinee|Dakkhinee|d|4
damion|Damion|h|4
damso|Damso|f|4
dancing-peoples|Dancing Peoples|d|8
dancing-peoples-mono|Dancing Peoples Mono|m|7
dancing-script|Dancing Script|h|4567
danfo|Danfo|d|4
dangrek|Dangrek|d|4
daritdol|Daritdol|d|9
darker-grotesque|Darker Grotesque|s|3456789
darn-display|Darn Display|d|48
darn-text|Darn Text|s|47
darumadrop-one|Darumadrop One|d|4
dasa|Dasa|h|4
datatype|Datatype|m|123456789
dau-sans|Dau Sans|s|123456789
daubenton|Daubenton|f|4
david-libre|David Libre|f|457
david-mono|David Mono|m|12345678
dawning-of-a-new-day|Dawning of a New Day|d|4
days-one|Days One|d|4
db-pixel|db-pixel|d|4
dehemi|Dehemi|d|4
dekko|Dekko|h|4
dela-gothic-one|Dela Gothic One|d|4
delicious-handrawn|Delicious Handrawn|d|4
delius|Delius|d|4
delius-swash-caps|Delius Swash Caps|d|4
delius-unicase|Delius Unicase|d|47
della-respira|Della Respira|d|4
demir-rounded-smoothtype|Demir Rounded Smoothtype|d|4
denk-one|Denk One|d|4
denpa-font|Denpa Font|m|4
departure-mono|Departure Mono|m|4
devadot|Devadot|d|4
devonshire|Devonshire|d|4
dhivehi-muraka|Dhivehi Muraka|s|4
dhurjati|Dhurjati|d|4
dhyana|Dhyana|s|47
dialup-script|Dialup Script|h|4
didact-gothic|Didact Gothic|s|4
didactic|Didactic|f|34567
digital-numbers|Digital Numbers|m|4
dindot|DINDOT|d|4567
dinh-tuong|Dinh Tuong|d|45678
dinish|DINish|s|3456789
dinish-condensed|DINish Condensed|s|3456789
dinish-expanded|DINish Expanded|s|3456789
dinsical|Dinsical|s|3456789
diphylleia|Diphylleia|f|4
diplomata|Diplomata|d|4
diplomata-sc|Diplomata SC|d|4
ditchling|Ditchling|f|47
ditchling-titling-mt|Ditchling Titling MT|d|37
dm-mono|DM Mono|m|345
dm-sans|DM Sans|s|123456789
dm-sans-mn|DM Sans MN|s|123456789
dm-serif-display|DM Serif Display|d|4
dm-serif-text|DM Serif Text|f|4
dn-pixel|DN Pixel|d|4
do-hyeon|Do Hyeon|d|4
dokdo|Dokdo|d|4
domine|Domine|f|4567
donegal-one|Donegal One|f|4
dongle|Dongle|d|347
doordarius-display|DoorDarius Display|s|456789
doppio-one|Doppio One|s|4
dorsa|Dorsa|d|4
dosis|Dosis|d|2345678
dotastra-nova|Dotastra Nova|d|123456789
dotastra-roma|Dotastra Roma|d|123456789
dotgothic16|DotGothic16|d|4
dotmatrix-code|DotMatrix Code|m|47
dotmatrix-code-condensed|DotMatrix Code Condensed|m|47
dotmatrix-code-expanded|DotMatrix Code Expanded|m|47
dotmatrix-code-extra-expanded|DotMatrix Code ExtraExpanded|m|47
dotmatrix-code-semi-expanded|DotMatrix Code SemiExpanded|m|47
dotmatrix-code-ultraexpanded|DotMatrix Code UltraExpanded|m|47
dotmatrix-mono|DotMatrix Mono|m|47
dotmatrix-mono-condensed|DotMatrix Mono Condensed|m|47
dotmatrix-mono-expanded|DotMatrix Mono Expanded|m|47
dotmatrix-mono-extra-expanded|DotMatrix Mono ExtraExpanded|m|47
dotmatrix-mono-semi-expanded|DotMatrix Mono SemiExpanded|m|47
dotmatrix-mono-ultraexpanded|DotMatrix Mono UltraExpanded|m|47
dotmatrix-sans|DotMatrix Sans|s|47
dotmatrix-sans-condensed|DotMatrix Sans Condensed|s|47
dotmatrix-sans-expanded|DotMatrix Sans Expanded|s|47
dotmatrix-sans-extra-expanded|DotMatrix Sans ExtraExpanded|s|47
dotmatrix-sans-semi-expanded|DotMatrix Sans SemiExpanded|s|47
dotmatrix-sans-ultraexpanded|DotMatrix Sans UltraExpanded|s|47
doto|Doto|d|123456789
dotum|Dotum|s|4
dotumche|DotumChe|s|4
doulos-sil|Doulos SIL|f|4
dr-sugiyama|Dr Sugiyama|d|4
draft-grotesk|Draft Grotesk|s|3456789
drafting-mono|Drafting Mono|m|1234567
drafting-mono-sc|Drafting Mono SC|m|1234567
dseg14-classic|DSEG14 Classic|d|347
dseg14-classic-mini|DSEG14 Classic Mini|d|347
dseg14-modern|DSEG14 Modern|d|347
dseg14-modern-mini|DSEG14 Modern Mini|d|347
dseg7-classic|DSEG7 Classic|d|347
dseg7-classic-mini|DSEG7 Classic Mini|d|347
dseg7-modern|DSEG7 Modern|d|347
dseg7-modern-mini|DSEG7 Modern Mini|d|347
dseg7-segg-chan|DSEG7 SEGG CHAN|d|4
dseg7-segg-chan-mini|DSEG7 SEGG CHAN Mini|d|4
dubnium-serif|Dubnium Serif|f|345678
durance|Durance|f|456789
duru-sans|Duru Sans|s|4
dyasta-sans|Dyasta Sans|s|47
dyekon|Dyekon|s|34679
dyekon-mono|Dyekon Mono|m|47
dyekon-text|Dyekon Text|s|47
dynalight|Dynalight|d|4
dynapuff|DynaPuff|d|4567
eagle-lake|Eagle Lake|d|4
early-summer-serif-vf|Early Summer Serif VF|f|3456789
east-sea-dokdo|East Sea Dokdo|d|4
easytype-focus|EasyType Focus|s|47
easytype-sans|EasyType Sans|s|47
easytype-steady|EasyType Steady|s|47
eater|Eater|d|4
eb-garamond|EB Garamond|f|45678
economica|Economica|d|47
eczar|Eczar|f|45678
edu-au-vic-wa-nt-arrows|Edu AU VIC WA NT Arrows|h|4567
edu-au-vic-wa-nt-dots|Edu AU VIC WA NT Dots|h|4567
edu-au-vic-wa-nt-guides|Edu AU VIC WA NT Guides|h|4567
edu-au-vic-wa-nt-hand|Edu AU VIC WA NT Hand|h|4567
edu-au-vic-wa-nt-pre|Edu AU VIC WA NT Pre|h|4567
edu-nsw-act-cursive|Edu NSW ACT Cursive|h|4567
edu-nsw-act-foundation|Edu NSW ACT Foundation|h|4567
edu-nsw-act-hand-pre|Edu NSW ACT Hand Pre|h|4567
edu-qld-beginner|Edu QLD Beginner|h|4567
edu-qld-hand|Edu QLD Hand|h|4567
edu-sa-beginner|Edu SA Beginner|h|4567
edu-sa-hand|Edu SA Hand|h|4567
edu-tas-beginner|Edu TAS Beginner|h|4567
edu-vic-wa-nt-beginner|Edu VIC WA NT Beginner|h|4567
edu-vic-wa-nt-hand|Edu VIC WA NT Hand|h|4567
edu-vic-wa-nt-hand-pre|Edu VIC WA NT Hand Pre|h|4567
eight-mile-sans|Eight Mile Sans|s|123456789
eixample|Eixample|s|123456789
ek-mukta|Ek Mukta|s|2345678
el-messiri|El Messiri|s|4567
elastre|Elastre|d|4
eldur|eldur|m|5
electrolize|Electrolize|d|4
eleko|Eleko|d|345678
elms-sans|Elms Sans|s|123456789
elounda|Elounda|d|4
elsie|Elsie|d|49
elsie-swash-caps|Elsie Swash Caps|d|49
elstob|Elstob|f|2345678
emblema-one|Emblema One|d|4
emilys-candy|Emilys Candy|d|4
emine|Emine|s|123456789
empo-sans-1|Empo Sans 1|s|123456789
empo-sans-2|Empo Sans 2|s|123456789
encode-sans|Encode Sans|s|123456789
encode-sans-condensed|Encode Sans Condensed|s|123456789
encode-sans-expanded|Encode Sans Expanded|s|123456789
encode-sans-sc|Encode Sans SC|s|123456789
encode-sans-semi-condensed|Encode Sans Semi Condensed|s|123456789
encode-sans-semi-expanded|Encode Sans Semi Expanded|s|123456789
engagement|Engagement|d|4
englebert|Englebert|d|4
enriqueta|Enriqueta|d|4567
ephesis|Ephesis|d|4
epilogue|Epilogue|s|123456789
epunda-sans|Epunda Sans|s|3456789
epunda-slab|Epunda Slab|f|3456789
erica-one|Erica One|d|4
esteban|Esteban|f|4
estedad|Estedad|s|123456789
estonia|Estonia|d|4
estrada|Estrada|d|34567
eudoxus-sans|Eudoxus Sans|s|234578
euphoria-script|Euphoria Script|d|4
ewert|Ewert|d|4
exile|Exile|d|4
exo|Exo|s|123456789
exo-2|Exo 2|s|123456789
expletus-sans|Expletus Sans|d|4567
explora|Explora|d|4
eyebeam|Eyebeam|d|4
ezhuthu-mono|Ezhuthu Mono|m|47
facade|Facade|d|123456789
faculty-glyphic|Faculty Glyphic|s|4
fahkwang|Fahkwang|s|234567
faience|Faience|f|34579
familjen-grotesk|Familjen Grotesk|s|4567
fantasque-sans-mono|Fantasque Sans Mono|m|47
fanwood-text|Fanwood Text|f|4
farid|Farid|h|4
farro|Farro|s|3457
farsan|Farsan|d|4
fascinate|Fascinate|d|4
fascinate-inline|Fascinate Inline|d|4
faster-one|Faster One|d|4
fasthand|Fasthand|d|4
fauna-one|Fauna One|f|4
faustina|Faustina|f|345678
fawzar-azhagu|Fawzar Azhagu|d|7
fawzar-thullal|Fawzar Thullal|d|7
federant|Federant|d|4
federo|Federo|s|4
felipa|Felipa|d|4
fenix|Fenix|f|4
ferrum-mono|Ferrum Mono|m|12345678
ferrum-mono-experimental|Ferrum Mono Experimental|m|12345678
ferrum-trio|Ferrum Trio|s|12345678
fervojo|Fervojo|s|134567
festive|Festive|d|4
ffwd-mono|FFWD Mono|m|34567
ffwd-sans|FFWD Sans|s|3456789
ficus|Ficus|s|3456789
figtree|Figtree|s|3456789
finger-paint|Finger Paint|d|4
finlandica|Finlandica|s|4567
finlandica-headline|Finlandica Headline|s|123456789
finlandica-text|Finlandica Text|s|123456789
fira-code|Fira Code|m|34567
fira-mono|Fira Mono|m|457
fira-sans|Fira Sans|s|123456789
fira-sans-condensed|Fira Sans Condensed|s|123456789
fira-sans-extra-condensed|Fira Sans Extra Condensed|s|123456789
firago|FiraGO|s|123456789
firjar|Firjar|d|12345678
fis|Fis|m|4
fixel-display|Fixel Display|s|123456789
fixel-text|Fixel Text|s|123456789
fizono|Fizono|m|3456789
fizzy-bubbles-code|Fizzy Bubbles Code|m|47
fjalla-one|Fjalla One|s|4
fjellrune|Fjellrune|d|4
fjord-one|Fjord One|f|4
flamenco|Flamenco|d|34
flavors|Flavors|d|4
fleur-de-leah|Fleur De Leah|d|4
fliege-mono|Fliege Mono|m|123456789
flourish|Flourish|h|47
flow-block|Flow Block|d|4
flow-circular|Flow Circular|d|4
flow-rounded|Flow Rounded|d|4
fluma|Fluma|d|4
fluvent-mono|Fluvent Mono|m|4567
fluvent-sans-serif|Fluvent Sans Serif|s|4567
fluvent-serif|Fluvent Serif|f|4567
foldit|Foldit|d|123456789
fondamento|Fondamento|d|4
fontdiner-swanky|Fontdiner Swanky|d|4
format-1452|Format 1452|s|5
formera|Formera|s|34
forum|Forum|d|4
fourteen-segment|Fourteen Segment|d|4
fragment-mono|Fragment Mono|m|4
fragment-mono-sc|Fragment Mono SC|m|4
francois-one|Francois One|s|4
frank-ruhl-libre|Frank Ruhl Libre|f|3456789
fraunces|Fraunces|f|123456789
freckle-face|Freckle Face|d|4
fredericka-the-great|Fredericka the Great|d|4
fredoka|Fredoka|s|34567
fredoka-one|Fredoka One|d|4
freehand|Freehand|d|4
freeman|Freeman|d|4
fresca|Fresca|d|4
frijole|Frijole|d|4
fruktur|Fruktur|d|4
frytyranno|FryTyranno|h|4
fugaz-one|Fugaz One|d|4
fuggles|Fuggles|d|4
funever-sans-display|Funever Sans Display|d|123456789
funiko|Funiko|h|4
funnel-display|Funnel Display|d|345678
funnel-sans|Funnel Sans|s|345678
fusion-kai-g|Fusion Kai G|h|4
fusion-kai-j|Fusion Kai J|h|4
fusion-kai-t|Fusion Kai T|h|4
fusion-pixel-10px-monospaced-jp|Fusion Pixel 10px Monospaced JP|d|4
fusion-pixel-10px-monospaced-kr|Fusion Pixel 10px Monospaced KR|d|4
fusion-pixel-10px-monospaced-sc|Fusion Pixel 10px Monospaced SC|d|4
fusion-pixel-10px-monospaced-tc|Fusion Pixel 10px Monospaced TC|d|4
fusion-pixel-10px-proportional-jp|Fusion Pixel 10px Proportional JP|d|4
fusion-pixel-10px-proportional-kr|Fusion Pixel 10px Proportional KR|d|4
fusion-pixel-10px-proportional-sc|Fusion Pixel 10px Proportional SC|d|4
fusion-pixel-10px-proportional-tc|Fusion Pixel 10px Proportional TC|d|4
fusion-pixel-12px-monospaced-jp|Fusion Pixel 12px Monospaced JP|d|4
fusion-pixel-12px-monospaced-kr|Fusion Pixel 12px Monospaced KR|d|4
fusion-pixel-12px-monospaced-sc|Fusion Pixel 12px Monospaced SC|d|4
fusion-pixel-12px-monospaced-tc|Fusion Pixel 12px Monospaced TC|d|4
fusion-pixel-12px-proportional-jp|Fusion Pixel 12px Proportional JP|d|4
fusion-pixel-12px-proportional-kr|Fusion Pixel 12px Proportional KR|d|4
fusion-pixel-12px-proportional-sc|Fusion Pixel 12px Proportional SC|d|4
fusion-pixel-12px-proportional-tc|Fusion Pixel 12px Proportional TC|d|4
fusion-pixel-8px-monospaced-jp|Fusion Pixel 8px Monospaced JP|d|4
fusion-pixel-8px-monospaced-kr|Fusion Pixel 8px Monospaced KR|d|4
fusion-pixel-8px-monospaced-sc|Fusion Pixel 8px Monospaced SC|d|4
fusion-pixel-8px-monospaced-tc|Fusion Pixel 8px Monospaced TC|d|4
fusion-pixel-8px-proportional-jp|Fusion Pixel 8px Proportional JP|d|4
fusion-pixel-8px-proportional-kr|Fusion Pixel 8px Proportional KR|d|4
fusion-pixel-8px-proportional-sc|Fusion Pixel 8px Proportional SC|d|4
fusion-pixel-8px-proportional-tc|Fusion Pixel 8px Proportional TC|d|4
fust-and-schoeffer|Fust & Schoeffer|f|4
fustat|Fustat|s|2345678
fuzzy-bubbles|Fuzzy Bubbles|d|47
ga-maamli|Ga Maamli|d|4
gabarito|Gabarito|d|456789
gabriela|Gabriela|d|4
gaegu|Gaegu|d|347
gafata|Gafata|d|4
gajraj-one|Gajraj One|d|4
galada|Galada|d|4
galdeano|Galdeano|s|4
galindo|Galindo|d|4
galmuri-mono11|GalmuriMono11|m|4
galmuri-mono7|GalmuriMono7|m|4
galmuri-mono9|GalmuriMono9|m|4
galmuri11|Galmuri11|d|47
galmuri14|Galmuri14|d|4
galmuri7|Galmuri7|d|4
galmuri9|Galmuri9|d|4
gamja-flower|Gamja Flower|d|4
gantari|Gantari|s|123456789
garamontio|Garamontio|f|45678
gasoek-one|Gasoek One|d|4
gatilab-sans|Gatilab Sans|s|3456789
gawitbap|Gawitbap|d|9
gayathri|Gayathri|d|147
geist|Geist|s|123456789
geist-charts|Geist Charts|m|4
geist-hex|Geist Hex|m|4
geist-markdown|Geist Markdown|s|4
geist-mono|Geist Mono|m|123456789
geist-pixel|Geist Pixel|d|4
geist-proof|Geist Proof|s|4
geist-rounded|Geist Rounded|s|123456789
geist-sans|Geist Sans|s|123456789
geist-secrets|Geist Secrets|m|4
geist-serif|Geist Serif|d|4
geist-serif-kr|Geist Serif KR|f|4
geist-shortcuts|Geist Shortcuts|s|4
geist-spoilers|Geist Spoilers|s|4
geist-subtext|Geist Subtext|s|4
gelasio|Gelasio|f|4567
gemunu-libre|Gemunu Libre|d|2345678
genaminto|Genaminto|d|4
general-gothic|General Gothic|s|23456789
genjyuu-gothic|Genjyuu Gothic|s|1234579
genkigothic2-jp|GenKiGothic2 JP|s|34579
genkigothic2-tc|GenKiGothic2 TC|s|34579
genkigothic2-tw|GenKiGothic2 TW|s|34579
genkimin2-jp|GenKiMin2 JP|f|345679
genkimin2-tc|GenKiMin2 TC|f|345679
genkimin2-tw|GenKiMin2 TW|f|345679
genos|Genos|d|123456789
genryumin2-jp|GenRyuMin2 JP|f|345679
gensekigothic2-jp|GenSekiGothic2 JP|s|34579
gensekigothic2-tc|GenSekiGothic2 TC|s|34579
gensekigothic2-tw|GenSekiGothic2 TW|s|34579
gensenrounded2-jp|GenSenRounded2 JP|s|34579
gensenrounded2-tc|GenSenRounded2 TC|s|34579
gentium|Gentium|f|45678
gentium-book|Gentium Book|f|4567
gentium-book-basic|Gentium Book Basic|f|47
gentium-book-plus|Gentium Book Plus|f|47
gentium-plus|Gentium Plus|f|47
genwanmin2-jp|GenWanMin2 JP|f|3456
genyogothic2-jp|GenYoGothic2 JP|s|34579
genyogothic2-pjp|GenYoGothic2 PJP|s|34579
genyogothic2-tc|GenYoGothic2 TC|s|34579
genyogothic2-tw|GenYoGothic2 TW|s|34579
genyomin2-jp|GenYoMin2 JP|f|345679
genyomin2-pjp|GenYoMin2 PJP|f|345679
genyomin2-tc|GenYoMin2 TC|f|345679
genyomin2-tw|GenYoMin2 TW|f|345679
genze|Genze|m|47
geo|Geo|d|4
geologica|Geologica|s|123456789
geom|Geom|s|3456789
geomini|Geomini|s|2345678
georama|Georama|d|123456789
geostar|Geostar|d|4
geostar-fill|Geostar Fill|d|4
germania-one|Germania One|d|4
gfs-didot|GFS Didot|f|4
gfs-neohellenic|GFS Neohellenic|s|47
gideon-roman|Gideon Roman|d|4
gidole|Gidole|s|4
gidugu|Gidugu|d|4
gilda-display|Gilda Display|d|4
giphurs|Giphurs|s|123456789
giphurs-sc|Giphurs SC|s|123456789
girassol|Girassol|d|4
gitunik|Gitunik|s|4
give-you-glory|Give You Glory|h|4
gl-curulminamoto|GL-CurulMinamoto|d|3
gl-novantiquaminamoto|GL-NovantiquaMinamoto|d|5
glacial-indifference|Glacial Indifference|s|4567
glade|Glade|s|47
glade-pro|Glade Pro|s|34679
glass-antiqua|Glass Antiqua|d|4
glegoo|Glegoo|f|47
glf-alofon|GLF Alofon|s|123456789
glf-amara|GLF Amara|f|123456789
glf-cikutra|GLF Cikutra|d|23456789
glf-fonem|GLF Fonem|s|123456789
glf-grafem|GLF Grafem|s|123456789
glf-murca|GLF Murca|d|456789
glf-tembana|GLF Tembana|d|4
glide|Glide|s|123456789
global-currency-sans|Global Currency Sans|s|3456789
gloock|Gloock|d|4
gloria-hallelujah|Gloria Hallelujah|d|4
glory|Glory|d|12345678
gluten|Gluten|d|123456789
goblin-one|Goblin One|d|4
gochi-hand|Gochi Hand|d|4
goeist|Goeist|s|123456789
goeist-mono|Goeist Mono|m|123456789
goldman|Goldman|d|47
golos-text|Golos Text|s|456789
google-sans|Google Sans|s|4567
google-sans-code|Google Sans Code|m|345678
google-sans-flex|Google Sans Flex|s|123456789
google-sans-gurage|Google Sans Gurage|s|4567
google-sans-khmer-loopless|Google Sans Khmer Loopless|s|4567
google-sans-lao-loopless|Google Sans Lao Loopless|s|4567
google-sans-thai-loopless|Google Sans Thai Loopless|s|4567
gorditas|Gorditas|d|47
gothic-a1|Gothic A1|s|123456789
gothic-gumdrop|Gothic Gumdrop|d|4
gotu|Gotu|s|4
goudy-bookletter-1911|Goudy Bookletter 1911|d|4
goupe|Goupe|d|4
gowun-batang|Gowun Batang|f|47
gowun-dodum|Gowun Dodum|s|4
gpf-goldstein-grotesk-condensed-vf|GPF Goldstein Grotesk condensed VF|s|123456789
gpf-goldstein-grotesk-vf|GPF Goldstein Grotesk VF|s|123456789
gpf-goldstein-schweizer-condensed-vf|GPF Goldstein Schweizer condensed VF|s|123456789
gpf-goldstein-schweizer-vf|GPF Goldstein Schweizer VF|s|123456789
graduate|Graduate|d|4
gran|Gran|d|3479
grand-hotel|Grand Hotel|d|4
grandiflora-one|Grandiflora One|d|4
grandstander|Grandstander|d|123456789
grape-nuts|Grape Nuts|d|4
graticule-mono|Graticule Mono|m|3457
gravitas-one|Gravitas One|d|4
great-vibes|Great Vibes|d|4
grechen-fuemen|Grechen Fuemen|d|4
grenze|Grenze|f|123456789
grenze-gotisch|Grenze Gotisch|d|123456789
grey-qo|Grey Qo|d|4
griffy|Griffy|d|4
groef-sans|Groef Sans|s|1234567
grotesk|Grotesk|s|23456
gruezirun-semi-mono|GrüeziRun semi-mono|m|12345678
gruppo|Gruppo|d|4
gubeungwan|Gubeungwan|d|4
gudea|Gudea|s|47
gugi|Gugi|d|4
gulax|Gulax|d|4
gulim|Gulim|s|4
gulimche|GulimChe|s|4
gulzar|Gulzar|d|4
gulzar-nastaliq|Gulzar Nastaliq|f|4
gungsuh|Gungsuh|f|4
gungsuhche|GungsuhChe|f|4
gupter|Gupter|f|457
gurajada|Gurajada|d|4
gveret-levin|Gveret Levin|d|4
gwendolyn|Gwendolyn|d|47
gwiyal|Gwiyal|h|7
habibi|Habibi|f|4
hachi-maru-pop|Hachi Maru Pop|d|4
hada-batang|Hada Batang|f|47
hada-condensed|Hada Condensed|s|34578
hada-mono|Hada Mono|m|47
hada-round|Hada Round|s|34579
hada-sans|Hada Sans|s|123456789
hahmlet|Hahmlet|f|123456789
halant|Halant|f|34567
halibut|Halibut|f|1
halo-rounded|Halo Rounded|s|34567
hamlet|Hamlet|f|4
hammersmith-one|Hammersmith One|s|4
hanalei|Hanalei|d|4
hanalei-fill|Hanalei Fill|d|4
handjet|Handjet|d|123456789
handlee|Handlee|h|4
hanken-grotesk|Hanken Grotesk|s|123456789
hankha|Hankha|d|4
hanuman|Hanuman|f|123456789
happy-monkey|Happy Monkey|d|4
harmattan|Harmattan|s|4567
hasklig|Hasklig|m|2345679
haskoy|Haskoy|s|12345678
haunted-bevel|Haunted Bevel|d|4567
haunted-bevel-mono|Haunted Bevel Mono|d|4567
hauora-sans|Hauora Sans|s|2345678
heading-west|Heading West|h|4
headland-one|Headland One|f|4
heblock|Heblock|s|123456789
hedvig-letters-sans|Hedvig Letters Sans|s|4
hedvig-letters-serif|Hedvig Letters Serif|f|4
heebo|Heebo|s|123456789
heliopause|Heliopause|s|467
heliopause-mono|Heliopause Mono|m|467
helix-mono|Helix Mono|m|234567
henny-penny|Henny Penny|d|4
hepta-slab|Hepta Slab|f|123456789
hermeneus-one|Hermeneus One|d|4
herr-von-muellerhoff|Herr Von Muellerhoff|d|4
heuristica|Heuristica|f|47
hi-melody|Hi Melody|d|4
hibana|Hibana|s|4
hibana-sc|Hibana SC|s|4
hibiscus-sans|Hibiscus Sans|s|4
hibur-mono|Hibur Mono|m|4
hina-mincho|Hina Mincho|d|4
hind|Hind|s|34567
hind-colombo|Hind Colombo|s|34567
hind-guntur|Hind Guntur|s|34567
hind-jalandhar|Hind Jalandhar|s|34567
hind-kochi|Hind Kochi|s|34567
hind-madurai|Hind Madurai|s|34567
hind-mysuru|Hind Mysuru|s|34567
hind-siliguri|Hind Siliguri|s|34567
hind-vadodara|Hind Vadodara|s|34567
holtwood-one-sc|Holtwood One SC|d|4
homebreaks-347|Homebreaks 347|f|123456789
homemade-apple|Homemade Apple|d|4
homenaje|Homenaje|s|4
honk|Honk|d|4
horatio-sans-serif|Horatio Sans Serif|h|47
hornbook|Hornbook|f|47
host-grotesk|Host Grotesk|s|345678
hovden-stitch|Hovden Stitch|d|4
howl-shattered-display|Howl Shattered Display|d|4
howl-shattered-grotesque|Howl Shattered Grotesque|d|4
howling-eqhi-sans-lite|Howling EqHi Sans Lite|s|34567
hubballi|Hubballi|s|4
hubot-sans|Hubot Sans|s|23456789
huninn|Huninn|s|4
hurricane|Hurricane|d|4
hyle-deco|Hyle Deco|d|4
ia-writer-duo|iA Writer Duo|m|4567
ia-writer-mono|iA Writer Mono|m|4567
ia-writer-quattro|iA Writer Quattro|s|4567
iansui|Iansui|h|4
ibarra-real-nova|Ibarra Real Nova|d|4567
ibm-plex-mono|IBM Plex Mono|m|1234567
ibm-plex-sans|IBM Plex Sans|s|1234567
ibm-plex-sans-arabic|IBM Plex Sans Arabic|s|1234567
ibm-plex-sans-condensed|IBM Plex Sans Condensed|s|1234567
ibm-plex-sans-devanagari|IBM Plex Sans Devanagari|s|1234567
ibm-plex-sans-hebrew|IBM Plex Sans Hebrew|s|1234567
ibm-plex-sans-jp|IBM Plex Sans JP|s|1234567
ibm-plex-sans-kr|IBM Plex Sans KR|s|1234567
ibm-plex-sans-sc|IBM Plex Sans SC|s|1234567
ibm-plex-sans-tc|IBM Plex Sans TC|s|1234567
ibm-plex-sans-thai|IBM Plex Sans Thai|s|1234567
ibm-plex-sans-thai-looped|IBM Plex Sans Thai Looped|s|1234567
ibm-plex-serif|IBM Plex Serif|f|1234567
iceberg|Iceberg|d|4
iceland|Iceland|d|4
idiqlat|Idiqlat|f|234
igne|Igne|d|47
iiserrat|iiserrat|s|12
illusion-book|Illusion Book|d|4
ilmek-kanavice|Ilmek Kanavice|d|47
ilmek-orgu|Ilmek Orgu|d|47
ilmek-yeni-yil-kanavice|Ilmek Yeni Yil Kanavice|d|4
ilmek-yeni-yil-orgu|Ilmek Yeni Yil Orgu|d|4
im-fell-double-pica|IM Fell Double Pica|f|4
im-fell-double-pica-sc|IM Fell Double Pica SC|f|4
im-fell-dw-pica|IM Fell DW Pica|f|4
im-fell-dw-pica-sc|IM Fell DW Pica SC|f|4
im-fell-english|IM Fell English|f|4
im-fell-english-sc|IM Fell English SC|f|4
im-fell-french-canon|IM Fell French Canon|f|4
im-fell-french-canon-sc|IM Fell French Canon SC|f|4
im-fell-great-primer|IM Fell Great Primer|f|4
im-fell-great-primer-sc|IM Fell Great Primer SC|f|4
imago-mundi-mei|Imago Mundi Mei|d|4
imbue|Imbue|d|123456789
imperial-script|Imperial Script|d|4
imprima|Imprima|s|4
in-rainbow-kids|In Rainbow Kids|h|4
in-rainbow-kids-tracing|In Rainbow Kids Tracing|h|4
inclusive-sans|Inclusive Sans|s|34567
inconsolata|Inconsolata|m|23456789
inder|Inder|s|4
indiction|Indiction|d|4
indie-flower|Indie Flower|d|4
ingrid-darling|Ingrid Darling|d|4
inika|Inika|f|47
inknut-antiqua|Inknut Antiqua|f|3456789
inria-sans|Inria Sans|s|347
inria-serif|Inria Serif|d|347
inrond|Inrond|s|123456789
inspiration|Inspiration|d|4
instrument-sans|Instrument Sans|s|4567
instrument-serif|Instrument Serif|f|4
intel-one-mono|Intel One Mono|m|34567
inter|Inter|s|123456789
inter-khmer-looped|Inter Khmer Looped|s|123456789
inter-khmer-loopless|Inter Khmer Loopless|s|123456789
inter-myanmar|Inter Myanmar|s|123456789
inter-thai-looped|Inter Thai Looped|s|123456789
inter-thai-loopless|Inter Thai Loopless|s|123456789
inter-tight|Inter Tight|d|123456789
interlope|Interlope|h|4
intern|Intern|s|123456789
interop|Interop|s|12345678
interval|Interval|d|457
involta-volki|Involta Volki|s|345678
iosevka|Iosevka|m|123456789
iosevka-aile|Iosevka Aile|s|123456789
iosevka-charon|Iosevka Charon|m|3457
iosevka-charon-mono|Iosevka Charon Mono|m|3457
iosevka-curly|Iosevka Curly|m|123456789
iosevka-curly-slab|Iosevka Curly Slab|m|123456789
iosevka-etoile|Iosevka Etoile|f|123456789
iosevka-ss01|Iosevka SS01|m|123456789
iosevka-ss02|Iosevka SS02|m|123456789
iosevka-ss03|Iosevka SS03|m|123456789
iosevka-ss04|Iosevka SS04|m|123456789
iosevka-ss05|Iosevka SS05|m|123456789
iosevka-ss06|Iosevka SS06|m|123456789
iosevka-ss07|Iosevka SS07|m|123456789
iosevka-ss08|Iosevka SS08|m|123456789
iosevka-ss09|Iosevka SS09|m|123456789
iosevka-ss10|Iosevka SS10|m|123456789
iosevka-ss11|Iosevka SS11|m|123456789
iosevka-ss12|Iosevka SS12|m|123456789
iosevka-ss13|Iosevka SS13|m|123456789
iosevka-ss14|Iosevka SS14|m|123456789
iosevka-ss15|Iosevka SS15|m|123456789
iosevka-ss16|Iosevka SS16|m|123456789
iosevka-ss17|Iosevka SS17|m|123456789
iosevka-ss18|Iosevka SS18|m|123456789
ioskeley-mono|Ioskeley Mono|m|123456789
iosvmata|Iosvmata|m|47
irawo|Irawo|d|4678
irish-grover|Irish Grover|d|4
irradiant|Irradiant|f|4567
island-moments|Island Moments|d|4
isometra|Isometra|d|4
istok-web|Istok Web|d|47
italiana|Italiana|d|4
italianno|Italianno|h|4
itim|Itim|d|4
jacquard-12|Jacquard 12|d|4
jacquard-12-charted|Jacquard 12 Charted|d|4
jacquard-24|Jacquard 24|d|4
jacquard-24-charted|Jacquard 24 Charted|d|4
jacquarda-bastarda-9|Jacquarda Bastarda 9|d|4
jacquarda-bastarda-9-charted|Jacquarda Bastarda 9 Charted|d|4
jacques-francois|Jacques Francois|d|4
jacques-francois-shadow|Jacques Francois Shadow|d|4
jaini|Jaini|d|4
jaini-purva|Jaini Purva|d|4
jaldi|Jaldi|s|47
jaro|Jaro|d|4
javidnam|Javidnam|d|34567
jelly-pixel-12px-mono-ja|Jelly Pixel 12px Mono ja|d|4
jelly-pixel-12px-mono-latin|Jelly Pixel 12px Mono latin|d|4
jelly-pixel-12px-prop-latin|Jelly Pixel 12px Prop latin|d|4
jersey-10|Jersey 10|d|4
jersey-10-charted|Jersey 10 Charted|d|4
jersey-15|Jersey 15|d|4
jersey-15-charted|Jersey 15 Charted|d|4
jersey-20|Jersey 20|d|4
jersey-20-charted|Jersey 20 Charted|d|4
jersey-25|Jersey 25|d|4
jersey-25-charted|Jersey 25 Charted|d|4
jessen|Jessen|f|4
jetbrains-mono|JetBrains Mono|m|12345678
jetbrains-mono-armenian|JetBrains Mono Armenian|m|12345678
jetflex-mono|JetFlex Mono|m|34567
jetflex-sans|JetFlex Sans|s|34567
jharokha|Jharokha|d|479
jilju|Jilju|d|8
jim-nightshade|Jim Nightshade|h|4
jiva-mono|Jiva Mono|m|4
joan|Joan|f|4
jockey-one|Jockey One|d|4
jolly-lodger|Jolly Lodger|d|4
jomhuria|Jomhuria|d|4
jomolhari|Jomolhari|d|4
joscelyn|Joscelyn|h|4
josefin-sans|Josefin Sans|d|1234567
josefin-slab|Josefin Slab|d|1234567
jost|Jost|s|123456789
joti-one|Joti One|d|4
jsmath-cmbx10|jsMath cmbx10|f|4
jsmath-cmex10|jsMath cmex10|f|4
jsmath-cmmi10|jsMath cmmi10|f|4
jsmath-cmr10|jsMath cmr10|f|4
jsmath-cmsy10|jsMath cmsy10|f|4
jsmath-cmti10|jsMath cmti10|f|4
jua|Jua|d|4
judson|Judson|f|47
julee|Julee|h|4
juliamono|JuliaMono|m|3456789
julius-sans-one|Julius Sans One|d|4
junction|Junction|s|347
junge|Junge|h|4
junicode-vf|Junicode VF|f|34567
jura|Jura|d|34567
jusaseon|Jusaseon|d|4
just-another-hand|Just Another Hand|h|4
just-me-again-down-here|Just Me Again Down Here|h|4
k2d|K2D|d|12345678
kabartma|Kabartma|d|4
kabartma-serit|Kabartma Serit|d|4
kablammo|Kablammo|d|4
kadwa|Kadwa|f|47
kaisei-decol|Kaisei Decol|f|457
kaisei-harunoumi|Kaisei HarunoUmi|f|457
kaisei-opti|Kaisei Opti|f|457
kaisei-tokumin|Kaisei Tokumin|f|4578
kakao-big-sans|Kakao Big Sans|s|478
kakao-small-sans|Kakao Small Sans|s|347
kalam|Kalam|h|347
kalem-kesik|Kalem Kesik|d|4
kalem-kontrast|Kalem Kontrast|d|4
kalem-lokum|Kalem Lokum|d|4
kalem-serit|Kalem Serit|d|4
kalnia|Kalnia|d|1234567
kalnia-glaze|Kalnia Glaze|d|1234567
kambuja-aksara-01x05|Kambuja Aksara 01x05|d|4567
kambuja-aksara-06x11|Kambuja Aksara 06x11|d|4567
kambuja-aksara-11x13|Kambuja Aksara 11x13|d|4567
kambuja-aksara-13x14|Kambuja Aksara 13x14|d|4567
kambuja-aksara-14x15|Kambuja Aksara 14x15|d|4567
kambuja-aksara-15x16|Kambuja Aksara 15x16|d|4567
kambuja-aksara-16x18|Kambuja Aksara 16x18|d|4567
kambuja-aksara-18x22|Kambuja Aksara 18x22|d|4567
kambuja-aksara-22x24|Kambuja Aksara 22x24|d|4567
kambuja-aksara-24x25|Kambuja Aksara 24x25|d|4567
kambuja-aksara-25x26|Kambuja Aksara 25x26|d|4567
kambuja-aksara-26x27|Kambuja Aksara 26x27|d|4567
kameron|Kameron|f|4567
kanchenjunga|Kanchenjunga|s|4567
kandilo|Kandilo|f|23456789
kandilo-mk|Kandilo MK|f|23456789
kandilo-sans|Kandilo Sans|s|23456789
kandilo-sans-mk|Kandilo Sans MK|s|23456789
kanit|Kanit|s|123456789
kantumruy-pro|Kantumruy Pro|s|1234567
kapakana|Kapakana|d|34
karantina|Karantina|d|347
kariye|Kariye|d|34
karla|Karla|s|2345678
karma|Karma|f|34567
karmilla|Karmilla|s|47
karumbi|Karumbi|h|4
katagami-mono|Katagami Mono|m|1234567
katagami-round|Katagami Round|s|123456789
katagami-sans|Katagami Sans|s|123456789
katagami-serif|Katagami Serif|f|123456789
katagami-text|Katagami Text|s|123456789
katahdin-round|Katahdin Round|d|7
katibeh|Katibeh|d|4
kaushan-script|Kaushan Script|d|4
kavivanar|Kavivanar|d|4
kavoon|Kavoon|d|4
kawkab-mono|Kawkab Mono|m|347
kay-pho-du|Kay Pho Du|f|4567
kdam-thmor-pro|Kdam Thmor Pro|d|4
keania-one|Keania One|d|4
kecal|Kecal|s|2345678
kecks-pixel|Kecks Pixel|d|4
kedebideri|Kedebideri|s|456789
kelly-slab|Kelly Slab|d|4
kenia|Kenia|d|4
kerberos|Kerberos|f|34567
kestral-sans|Kestral Sans|s|123456789
khand|Khand|s|34567
khar-bokhar|Khar Bokhar|d|34
khoshkhat|KhoshKhat|s|3456789
khoshkhat-color|KhoshKhat Color|s|3456789
khula|Khula|s|34678
kibernetyk-mono|Kibernetyk Mono|m|1234567
kierkegaard|Kierkegaard|f|45678
kierkegaard-sc|Kierkegaard SC|f|45678
kings|Kings|d|4
kinto-sans|Kinto Sans|s|134579
kirang-haerang|Kirang Haerang|d|4
kirk-mono|Kirk Mono|m|12345678
kirsch|kirsch|m|5
kite-one|Kite One|s|4
kiunmo|Kiunmo|d|4
kiwi-maru|Kiwi Maru|f|345
kjv1611|KJV1611|d|4
klee-one|Klee One|h|46
kn-yuanmo-sc|KN Yuanmo SC|d|9
knewave|Knewave|d|4
kodchasan|Kodchasan|s|234567
kode-mono|Kode Mono|m|4567
koh-santepheap|Koh Santepheap|f|13479
koho|KoHo|s|234567
kolker-brush|Kolker Brush|d|4
konkhmer-sleokchher|Konkhmer Sleokchher|d|4
korab-morph|Korab Morph|d|7
korab-reveal|Korab Reveal|d|4
kosugi|Kosugi|s|4
kosugi-maru|Kosugi Maru|s|4
kotta-one|Kotta One|f|4
koulen|Koulen|d|4
kozo|Kozo|m|13457
krama-brahmi|Krama Brahmi|s|347
kranky|Kranky|d|4
krathong|Krathong|d|4
kreadon|Kreadon|s|2345678
kreon|Kreon|f|34567
kripa|Kripa|d|123456789
kristi|Kristi|d|4
krona-one|Krona One|s|4
krub|Krub|s|234567
kubet-mono|Kubet Mono|m|4
kucuk-sans|Kucuk Sans|s|123456789
kufam|Kufam|s|456789
kuhmard|Kuhmard|f|7
kulim-park|Kulim Park|s|23467
kumar-one|Kumar One|d|4
kumar-one-outline|Kumar One Outline|d|4
kumbh-sans|Kumbh Sans|s|123456789
kurale|Kurale|f|4
kurodenwa-dial|Kurodenwa Dial|d|4
kutti-tamil|Kutti Tamil|h|4
la-belle-aurore|La Belle Aurore|d|4
labrada|Labrada|f|123456789
lacquer|Lacquer|d|4
lagoon|Lagoon|h|4
laila|Laila|d|34567
lakki-reddy|Lakki Reddy|d|4
lalezar|Lalezar|s|4
lamvong|Lamvong|d|4
lancelot|Lancelot|d|4
landui-pro|LandUI Pro|s|123456789
langar|Langar|d|4
lapidar-ewallee|Lapidar-Ewallee|d|456789
lateef|Lateef|f|2345678
lato|Lato|s|123456789
lavasciuga|Lavasciuga|d|7
lavender-waffles|LavenderWaffles|d|4
laviacio-display|Laviacio Display|d|4
laviacio-text|Laviacio Text|d|4
lavishly-yours|Lavishly Yours|d|4
lcd|LCD|d|4
lct-ciburial|LCT-Ciburial|s|4
lct-iptex|LCT Iptex|m|4567
lct-mogi|LCT Mogi|d|4
league-gothic|League Gothic|d|4
league-mono|League Mono|m|12345678
league-script|League Script|d|4
league-spartan|League Spartan|s|123456789
leckerli-one|Leckerli One|d|4
ledger|Ledger|f|4
legible-sans|Legible Sans|s|1234567
lekton|Lekton|m|47
lemon|Lemon|d|4
lemonada|Lemonada|d|34567
lemonaki-soft|Lemonaki Soft|d|347
lentariso|Lentariso|s|47
leon-sans|Leon Sans|s|123456789
leraw|Leraw|s|3456789
lesca|Lesca|s|3457
letterwell-infant|Letterwell Infant|f|4567
letterwell-infant-spaced|Letterwell Infant Spaced|f|4567
letterwell-primary|Letterwell Primary|f|4567
letterwell-primary-book|Letterwell Primary Book|f|4567
letterwell-primary-book-spaced|Letterwell Primary Book Spaced|f|4567
letterwell-primary-spaced|Letterwell Primary Spaced|f|4567
letterwell-reader|Letterwell Reader|f|4567
letterwell-reader-spaced|Letterwell Reader Spaced|f|4567
lexend|Lexend|s|123456789
lexend-deca|Lexend Deca|s|123456789
lexend-exa|Lexend Exa|s|123456789
lexend-giga|Lexend Giga|s|123456789
lexend-mega|Lexend Mega|s|123456789
lexend-peta|Lexend Peta|s|123456789
lexend-tera|Lexend Tera|s|123456789
lexend-zetta|Lexend Zetta|s|123456789
lexica-ultralegible|Lexica Ultralegible|s|47
lextrall|Lextrall|s|123456789
libertine-super|Libertine Super|d|123456789
libertinus-keyboard|Libertinus Keyboard|d|4
libertinus-mono|Libertinus Mono|m|4
libertinus-sans|Libertinus Sans|s|47
libertinus-serif|Libertinus Serif|f|467
libertinus-serif-display|Libertinus Serif Display|d|4
libre-barcode-128|Libre Barcode 128|d|4
libre-barcode-128-text|Libre Barcode 128 Text|d|4
libre-barcode-39|Libre Barcode 39|d|4
libre-barcode-39-extended|Libre Barcode 39 Extended|d|4
libre-barcode-39-extended-text|Libre Barcode 39 Extended Text|d|4
libre-barcode-39-text|Libre Barcode 39 Text|d|4
libre-barcode-ean13-text|Libre Barcode EAN13 Text|d|4
libre-baskerville|Libre Baskerville|f|4567
libre-bodoni|Libre Bodoni|f|4567
libre-caslon-condensed|Libre Caslon Condensed|f|4567
libre-caslon-display|Libre Caslon Display|d|4
libre-caslon-text|Libre Caslon Text|f|4567
libre-franklin|Libre Franklin|s|123456789
libron|Libron|f|47
licorice|Licorice|d|4
life-savers|Life Savers|d|478
lil-grotesk|Lil Grotesk|s|123456789
lilex|Lilex|m|1234567
lilita-one|Lilita One|d|4
lily-script-one|Lily Script One|d|4
limelight|Limelight|d|4
limen-mono|Limen Mono|m|12345678
limen-mono-cond|Limen Mono Cond|m|12345678
limgul-11|Limgul 11|d|47
limgul-12|Limgul 12|d|47
limgul-14|Limgul 14|d|47
limgul-16|Limgul 16|d|47
limgul-18|Limgul 18|d|47
limgul-24|Limgul 24|d|47
limgul-mono-11|Limgul Mono 11|d|47
limgul-mono-12|Limgul Mono 12|d|47
limgul-mono-14|Limgul Mono 14|d|47
limgul-mono-16|Limgul Mono 16|d|47
limgul-mono-18|Limgul Mono 18|d|47
limgul-mono-24|Limgul Mono 24|d|47
limn-sans|Limn Sans|s|123456789
linden-hill|Linden Hill|d|4
line-seed-jp|LINE Seed JP|s|1478
line-seed-sans|LINE Seed Sans|s|4789
line-seed-sans-kr|LINE Seed Sans KR|s|47
line-seed-sans-th|LINE Seed Sans TH|s|4789
line-seed-tw|LINE Seed TW|s|478
lineal|Lineal|s|123456789
lisa-la-grande|Lisa la Grande|d|4
lisin-cadre|Lisin Cadre|f|47
lisin-logic|Lisin Logic|s|47
lisin-studio|Lisin Studio|f|47
lisu-bosa|Lisu Bosa|f|23456789
liter|Liter|s|4
literata|Literata|f|23456789
little-character|Little Character|d|4
little-wonder|Little Wonder|d|4
liu-jian-mao-cao|Liu Jian Mao Cao|d|4
livvic|Livvic|s|12345679
lobster|Lobster|d|4
lobster-two|Lobster Two|d|47
loci|Loci|d|4
loetschberg|Lötschberg|d|123456789
loggia|Loggia|f|47
loligora|Loligora|s|123456789
londrina-outline|Londrina Outline|d|4
londrina-shadow|Londrina Shadow|d|4
londrina-sketch|Londrina Sketch|d|4
londrina-solid|Londrina Solid|d|1349
long-cang|Long Cang|h|4
long-zhu-ti|LongZhuTi|d|4
lora|Lora|f|4567
lotion|Lotion|m|123456789
love-light|Love Light|d|4
love-ya-like-a-sister|Love Ya Like A Sister|d|4
loved-by-the-king|Loved by the King|d|4
lovers-quarrel|Lovers Quarrel|d|4
luckiest-guy|Luckiest Guy|d|4
lugrasimo|Lugrasimo|h|4
lumanosimo|Lumanosimo|h|4
lumeo-sans|Lumeo Sans|s|123456789
lunar-sans-vf|Lunar Sans VF|s|123456789
lunasima|Lunasima|s|47
lusitana|Lusitana|f|47
lustria|Lustria|f|4
luxurious-roman|Luxurious Roman|d|4
luxurious-script|Luxurious Script|d|4
lxgw-marker-gothic|LXGW Marker Gothic|s|4
lxgw-wenkai|LXGW WenKai|h|345
lxgw-wenkai-kr|LXGW WenKai KR|h|345
lxgw-wenkai-mono-kr|LXGW WenKai Mono KR|h|345
lxgw-wenkai-mono-tc|LXGW WenKai Mono TC|m|347
lxgw-wenkai-tc|LXGW WenKai TC|h|347
lytkin|Lytkin|s|234567
m-plus-1|M PLUS 1|s|123456789
m-plus-1-code|M PLUS 1 Code|m|1234567
m-plus-1-code-lig|M PLUS 1 Code LIG|m|1234567
m-plus-1p|M PLUS 1p|s|1345789
m-plus-2|M PLUS 2|s|123456789
m-plus-code-latin|M PLUS Code Latin|m|1234567
m-plus-codelig-latin|M PLUS CodeLIG Latin|m|1234567
m-plus-rounded-1c|M PLUS Rounded 1c|s|1345789
m-plus-u|M PLUS U|s|123456789
m0-ink|M0 Ink|d|47
m0-ink-punkt|M0 Ink Punkt|d|47
ma-shan-zheng|Ma Shan Zheng|h|4
macondo|Macondo|d|4
macondo-swash-caps|Macondo Swash Caps|d|4
mada|Mada|s|23456789
madhuban|Madhuban|s|34567
madimi-one|Madimi One|d|4
magra|Magra|s|47
maiden-orange|Maiden Orange|d|4
maitree|Maitree|f|234567
major-mono-display|Major Mono Display|d|4
mako|Mako|s|4
mali|Mali|h|234567
malini|Malini|s|123456789
mallanna|Mallanna|s|4
maname|Maname|f|4
mandali|Mandali|s|4
mangonel|Mangonel|s|47
manjari|Manjari|d|147
manrope|Manrope|s|2345678
mansalva|Mansalva|d|4
manuale|Manuale|f|345678
manufacturing-consent|Manufacturing Consent|d|4
maorik|Maorik|s|34567
maple-mono|Maple Mono|m|12345678
marcellus|Marcellus|f|4
marcellus-sc|Marcellus SC|f|4
marck-script|Marck Script|d|4
margarine|Margarine|d|4
margazhi|Margazhi|d|47
marhey|Marhey|d|34567
markazi-text|Markazi Text|f|4567
marko-one|Marko One|f|4
marmelad|Marmelad|s|4
marquee|Marquee|d|47
martel|Martel|f|2346789
martel-sans|Martel Sans|s|2346789
martian-grotesk|Martian Grotesk|s|123456789
martian-mono|Martian Mono|m|12345678
marvel|Marvel|d|47
maschine|Maschine|m|5
matangi|Matangi|s|3456789
mate|Mate|d|4
mate-sc|Mate SC|f|4
matemasie|Matemasie|d|4
mathematical-sans|Mathematical Sans|s|23457
matris|Matris|d|4
matris-kod|Matris Kod|d|4
matrix-mono|Matrix Mono|m|4
matrix-sans|Matrix Sans|d|4
matte|Matte|s|123456789
mattern|Mattern|f|4
mattone|Mattone|s|479
maven-pro|Maven Pro|s|456789
mazius-display|Mazius Display|f|47
mckitrick|Mckitrick|d|4
mclaren|McLaren|d|4
mea-culpa|Mea Culpa|d|4
meandres|Meandres|h|4
meddon|Meddon|d|4
medeo-mono|Medeo Mono|m|123456789
medeo-pixel|Medeo Pixel|d|4
medeo-sans|Medeo Sans|s|123456789
medeo-serif|Medeo Serif|f|4
medievalsharp|MedievalSharp|d|4
medula-one|Medula One|d|4
meera-inimai|Meera Inimai|s|4
megrim|Megrim|d|4
meie-script|Meie Script|h|4
mekkdo|Mekkdo|d|123456789
mekorot|Mekorot|f|45678
menbere|Menbere|s|1234567
meow-script|Meow Script|h|4
merge-one|Merge One|s|4
merienda|Merienda|h|3456789
merienda-one|Merienda One|h|4
mero-the-hero|Mero The Hero|h|47
mero-the-hero-dotted-a|Mero The Hero Dotted A|h|4
mero-the-hero-dotted-b|Mero The Hero Dotted B|h|4
merriweather|Merriweather|f|3456789
merriweather-sans|Merriweather Sans|s|345678
mervale-script|Mervale Script|h|4
mess|Mess|d|4
messapia|Messapia|d|47
metal|Metal|d|4
metal-mania|Metal Mania|d|4
metamorphous|Metamorphous|d|4
metrophobic|Metrophobic|s|4
metropolitan-line|Metropolitan Line|s|4
miama|Miama|h|4
michroma|Michroma|d|4
micro-5|Micro 5|d|4
micro-5-charted|Micro 5 Charted|d|4
micro-grotesk|Micro Grotesk|s|123456789
microma-jp|Microma JP|d|47
mikhak|Mikhak|h|123456789
mikhak-fd|Mikhak-FD|h|123456789
milonga|Milonga|d|4
miltonian|Miltonian|d|4
miltonian-tattoo|Miltonian Tattoo|d|4
mimikro|Mimikro|h|34
mina|Mina|s|47
mingzat|Mingzat|s|4
minipax|Minipax|f|123456
miniver|Miniver|d|4
miracode|Miracode|m|4
miranda-sans|Miranda Sans|s|4567
miriam-libre|Miriam Libre|s|4567
mirza|Mirza|f|4567
miss-fajardose|Miss Fajardose|h|4
mitr|Mitr|s|234567
miyuscules|Miyuscules|d|5
mluvka|Mluvka|s|23456789
mochiy-pop-one|Mochiy Pop One|d|4
mochiy-pop-p-one|Mochiy Pop P One|d|4
modak|Modak|d|4
modern-antiqua|Modern Antiqua|d|4
moderustic|Moderustic|s|345678
modul|Modul|d|47
modul-dot|Modul Dot|d|47
modul-grid|Modul Grid|d|47
mogra|Mogra|d|4
mohave|Mohave|s|34567
moirai-one|Moirai One|d|4
mokkakgi|Mokkakgi|d|37
molander|Molander|h|4
molengo|Molengo|s|4
molle|Molle|d|4
momo-signature|Momo Signature|h|4
momo-trust-display|Momo Trust Display|d|4
momo-trust-sans|Momo Trust Sans|s|2345678
mona-sans|Mona Sans|s|23456789
mona-sans-mono|Mona Sans Mono|m|23456789
mona-sans-mono-condensed|Mona Sans Mono Condensed|m|23456789
mona-sans-mono-expanded|Mona Sans Mono Expanded|m|23456789
monaspace-argon|Monaspace Argon|m|2345678
monaspace-krypton|Monaspace Krypton|m|2345678
monaspace-neon|Monaspace Neon|m|2345678
monaspace-radon|Monaspace Radon|h|2345678
monaspace-xenon|Monaspace Xenon|m|2345678
monda|Monda|s|4567
monocraft|Monocraft|m|234679
monofett|Monofett|m|4
monogrid35|Monogrid35|m|12345
monoli|monoli|m|4
monomakh|Monomakh|d|4
monomaniac-one|Monomaniac One|d|4
mononoki|Mononoki|m|47
monorale|Monorale|s|123456789
monostain|Monostain|m|47
monoton|Monoton|d|4
monsieur-la-doulaise|Monsieur La Doulaise|d|4
montaga|Montaga|f|4
montagu-slab|Montagu Slab|d|1234567
montecarlo|MonteCarlo|d|4
montenegrin-gothic-one|Montenegrin Gothic One|f|4
montez|Montez|d|4
montserrat|Montserrat|s|123456789
montserrat-alternates|Montserrat Alternates|s|123456789
montserrat-arabic|Montserrat-Arabic|s|3456789
montserrat-subrayada|Montserrat Subrayada|d|47
montserrat-underline|Montserrat Underline|s|123456789
moo-lah-lah|Moo Lah Lah|d|4
mooli|Mooli|s|4
moon-dance|Moon Dance|d|4
morning-smudge|Morning Smudge|d|4
morrow-serif|Morrow Serif|f|47
moryarti-sans-limited|Moryarti Sans Limited|d|4
moul|Moul|d|4
moulpali|Moulpali|s|4
mountains-of-christmas|Mountains of Christmas|d|47
mourier|Mourier|d|4
mouse-memoirs|Mouse Memoirs|d|4
mozilla-headline|Mozilla Headline|s|234567
mozilla-text|Mozilla Text|s|234567
mozole-grotesk|Mozole Grotesk|s|23456789
mr-bedfort|Mr Bedfort|h|4
mr-dafoe|Mr Dafoe|h|4
mr-de-haviland|Mr De Haviland|h|4
mrs-saint-delafield|Mrs Saint Delafield|h|4
mrs-sheppards|Mrs Sheppards|d|4
ms-madi|Ms Madi|h|4
mukta|Mukta|s|2345678
mukta-mahee|Mukta Mahee|s|2345678
mukta-malar|Mukta Malar|s|2345678
mukta-vaani|Mukta Vaani|s|2345678
mulish|Mulish|s|23456789
multa-pecunia|Multa Pecunia|s|123456789
murecho|Murecho|s|123456789
museomoderno|MuseoModerno|d|123456789
my-soul|My Soul|d|4
mynerve|Mynerve|d|4
mystery-quest|Mystery Quest|d|4
nabla|Nabla|d|4
nacelle|Nacelle|s|12346789
nafile|Nafile|d|123456789
nagino|Nagino|d|5
najma-212|Najma 212|d|34567
nambli|Nambli|s|345678
namdhinggo|Namdhinggo|f|45678
nanum-brush-script|Nanum Brush Script|h|4
nanum-gothic|Nanum Gothic|s|478
nanum-gothic-coding|Nanum Gothic Coding|h|47
nanum-myeongjo|Nanum Myeongjo|f|478
nanum-pen-script|Nanum Pen Script|h|4
narnoor|Narnoor|s|45678
naskh-mono|Naskh Mono|m|4
naskh-mono-wide|Naskh Mono Wide|m|4
nastaliq-khodkar|Nastaliq Khodkar|h|4
nata-sans|Nata Sans|s|123456789
national-park|National Park|s|2345678
nats|NATS|s|4
nebula-sans|Nebula Sans|s|345679
necto-mono|Necto Mono|m|4
nemoy|Nemoy|d|3456789
neonderthaw|Neonderthaw|d|4
neosfera-condensed-sans|Neosfera Condensed Sans|s|479
neosfera-display|Neosfera Display|d|479
neosfera-dither|Neosfera Dither|d|47
neosfera-dither-condensed|Neosfera Dither Condensed|d|47
neosfera-glitch|Neosfera Glitch|d|47
neosfera-glitch-condensed|Neosfera Glitch Condensed|d|47
neosfera-sans|Neosfera Sans|s|347
neosfera-serif|Neosfera Serif|f|347
nerko-one|Nerko One|h|4
neucha|Neucha|h|4
neun|Neun|h|4
neura-display|Neura Display|d|123456789
neusis|Neusis|f|234567
neuton|Neuton|d|23478
nevermind|Nevermind|s|123456789
new-amsterdam|New Amsterdam|s|4
new-heterodox-mono|New Heterodox Mono|m|47
new-rocker|New Rocker|d|4
new-tegomin|New Tegomin|f|4
newell|Newell|d|3456789
news-cycle|News Cycle|s|47
newsreader|Newsreader|f|2345678
neythal|Neythal|h|4
nf-pixels|NF Pixels|d|4
ngay-ngan|Ngay Ngan|s|123456789
niconne|Niconne|h|4
nimbra-sans|Nimbra Sans|s|3456789
nin|Nin|d|123456789
nini-mono|Nini Mono|m|13467
nini-sans|Nini Sans|s|13467
niramit|Niramit|s|234567
nixie-one|Nixie One|d|4
no-smear|No Smear|h|4
nobile|Nobile|s|457
noctilucenta|Noctilucenta|f|47
nokora|Nokora|s|123456789
nooga-mono|Nooga Mono|m|47
norican|Norican|h|4
norsveiga|Norsveiga|s|123456789
norwester|Norwester|d|4
nose-transport-13|Nose Transport 13|d|2347
nose-transport-16|Nose Transport 16|d|2347
nose-transport-9|Nose Transport 9|d|2347
nosifer|Nosifer|d|4
nosifer-caps|Nosifer Caps|d|4
notable|Notable|d|4
notch|Notch|f|4
nothing-you-could-do|Nothing You Could Do|d|4
noticia-text|Noticia Text|f|47
noto-kufi-arabic|Noto Kufi Arabic|s|123456789
noto-mono|Noto Mono|m|123456789
noto-music|Noto Music|s|4
noto-naskh-arabic|Noto Naskh Arabic|f|4567
noto-nastaliq-urdu|Noto Nastaliq Urdu|f|4567
noto-rashi-hebrew|Noto Rashi Hebrew|f|123456789
noto-sans|Noto Sans|s|123456789
noto-sans-adlam|Noto Sans Adlam|s|4567
noto-sans-adlam-unjoined|Noto Sans Adlam Unjoined|s|4567
noto-sans-anatolian-hieroglyphs|Noto Sans Anatolian Hieroglyphs|s|4
noto-sans-arabic|Noto Sans Arabic|s|123456789
noto-sans-armenian|Noto Sans Armenian|s|123456789
noto-sans-avestan|Noto Sans Avestan|s|4
noto-sans-balinese|Noto Sans Balinese|s|4567
noto-sans-bamum|Noto Sans Bamum|s|4567
noto-sans-bassa-vah|Noto Sans Bassa Vah|s|4567
noto-sans-batak|Noto Sans Batak|s|4
noto-sans-bengali|Noto Sans Bengali|s|123456789
noto-sans-bhaiksuki|Noto Sans Bhaiksuki|s|4
noto-sans-brahmi|Noto Sans Brahmi|s|4
noto-sans-buginese|Noto Sans Buginese|s|4
noto-sans-buhid|Noto Sans Buhid|s|4
noto-sans-canadian-aboriginal|Noto Sans Canadian Aboriginal|s|123456789
noto-sans-carian|Noto Sans Carian|s|4
noto-sans-caucasian-albanian|Noto Sans Caucasian Albanian|s|4
noto-sans-chakma|Noto Sans Chakma|s|4
noto-sans-cham|Noto Sans Cham|s|123456789
noto-sans-cherokee|Noto Sans Cherokee|s|123456789
noto-sans-chorasmian|Noto Sans Chorasmian|s|4
noto-sans-coptic|Noto Sans Coptic|s|4
noto-sans-cuneiform|Noto Sans Cuneiform|s|4
noto-sans-cypriot|Noto Sans Cypriot|s|4
noto-sans-cypro-minoan|Noto Sans Cypro Minoan|s|4
noto-sans-deseret|Noto Sans Deseret|s|4
noto-sans-devanagari|Noto Sans Devanagari|s|123456789
noto-sans-display|Noto Sans Display|d|123456789
noto-sans-duployan|Noto Sans Duployan|s|47
noto-sans-egyptian-hieroglyphs|Noto Sans Egyptian Hieroglyphs|s|4
noto-sans-elbasan|Noto Sans Elbasan|s|4
noto-sans-elymaic|Noto Sans Elymaic|s|4
noto-sans-ethiopic|Noto Sans Ethiopic|s|123456789
noto-sans-georgian|Noto Sans Georgian|s|123456789
noto-sans-glagolitic|Noto Sans Glagolitic|s|4
noto-sans-gothic|Noto Sans Gothic|s|4
noto-sans-grantha|Noto Sans Grantha|s|4
noto-sans-gujarati|Noto Sans Gujarati|s|123456789
noto-sans-gunjala-gondi|Noto Sans Gunjala Gondi|s|4567
noto-sans-gurmukhi|Noto Sans Gurmukhi|s|123456789
noto-sans-hanifi-rohingya|Noto Sans Hanifi Rohingya|s|4567
noto-sans-hanunoo|Noto Sans Hanunoo|s|4
noto-sans-hatran|Noto Sans Hatran|s|4
noto-sans-hebrew|Noto Sans Hebrew|s|123456789
noto-sans-hk|Noto Sans HK|s|123456789
noto-sans-imperial-aramaic|Noto Sans Imperial Aramaic|s|4
noto-sans-indic-siyaq-numbers|Noto Sans Indic Siyaq Numbers|s|4
noto-sans-inscriptional-pahlavi|Noto Sans Inscriptional Pahlavi|s|4
noto-sans-inscriptional-parthian|Noto Sans Inscriptional Parthian|s|4
noto-sans-javanese|Noto Sans Javanese|s|4567
noto-sans-jp|Noto Sans JP|s|123456789
noto-sans-kaithi|Noto Sans Kaithi|s|4
noto-sans-kannada|Noto Sans Kannada|s|123456789
noto-sans-kawi|Noto Sans Kawi|s|4567
noto-sans-kayah-li|Noto Sans Kayah Li|s|4567
noto-sans-kharoshthi|Noto Sans Kharoshthi|s|4
noto-sans-khmer|Noto Sans Khmer|s|123456789
noto-sans-khojki|Noto Sans Khojki|s|4
noto-sans-khudawadi|Noto Sans Khudawadi|s|4
noto-sans-kr|Noto Sans KR|s|123456789
noto-sans-lao|Noto Sans Lao|s|123456789
noto-sans-lao-looped|Noto Sans Lao Looped|s|123456789
noto-sans-lepcha|Noto Sans Lepcha|s|4
noto-sans-limbu|Noto Sans Limbu|s|4
noto-sans-linear-a|Noto Sans Linear A|s|4
noto-sans-linear-b|Noto Sans Linear B|s|4
noto-sans-lisu|Noto Sans Lisu|s|4567
noto-sans-lycian|Noto Sans Lycian|s|4
noto-sans-lydian|Noto Sans Lydian|s|4
noto-sans-mahajani|Noto Sans Mahajani|s|4
noto-sans-malayalam|Noto Sans Malayalam|s|123456789
noto-sans-mandaic|Noto Sans Mandaic|s|4
noto-sans-manichaean|Noto Sans Manichaean|s|4
noto-sans-marchen|Noto Sans Marchen|s|4
noto-sans-masaram-gondi|Noto Sans Masaram Gondi|s|4
noto-sans-mayan-numerals|Noto Sans Mayan Numerals|s|4
noto-sans-medefaidrin|Noto Sans Medefaidrin|s|4567
noto-sans-meetei-mayek|Noto Sans Meetei Mayek|s|123456789
noto-sans-mende-kikakui|Noto Sans Mende Kikakui|s|4
noto-sans-meroitic|Noto Sans Meroitic|s|4
noto-sans-miao|Noto Sans Miao|s|4
noto-sans-modi|Noto Sans Modi|s|4
noto-sans-mongolian|Noto Sans Mongolian|s|4
noto-sans-mono|Noto Sans Mono|m|123456789
noto-sans-mro|Noto Sans Mro|s|4
noto-sans-multani|Noto Sans Multani|s|4
noto-sans-myanmar|Noto Sans Myanmar|s|123456789
noto-sans-nabataean|Noto Sans Nabataean|s|4
noto-sans-nag-mundari|Noto Sans Nag Mundari|s|4567
noto-sans-nandinagari|Noto Sans Nandinagari|s|4
noto-sans-new-tai-lue|Noto Sans New Tai Lue|s|4567
noto-sans-newa|Noto Sans Newa|s|4
noto-sans-nko|Noto Sans NKo|s|4
noto-sans-nko-unjoined|Noto Sans NKo Unjoined|s|4567
noto-sans-nushu|Noto Sans Nushu|s|4
noto-sans-ogham|Noto Sans Ogham|s|4
noto-sans-ol-chiki|Noto Sans Ol Chiki|s|4567
noto-sans-old-hungarian|Noto Sans Old Hungarian|s|4
noto-sans-old-italic|Noto Sans Old Italic|s|4
noto-sans-old-north-arabian|Noto Sans Old North Arabian|s|4
noto-sans-old-permic|Noto Sans Old Permic|s|4
noto-sans-old-persian|Noto Sans Old Persian|s|4
noto-sans-old-sogdian|Noto Sans Old Sogdian|s|4
noto-sans-old-south-arabian|Noto Sans Old South Arabian|s|4
noto-sans-old-turkic|Noto Sans Old Turkic|s|4
noto-sans-oriya|Noto Sans Oriya|s|123456789
noto-sans-osage|Noto Sans Osage|s|4
noto-sans-osmanya|Noto Sans Osmanya|s|4
noto-sans-pahawh-hmong|Noto Sans Pahawh Hmong|s|4
noto-sans-palmyrene|Noto Sans Palmyrene|s|4
noto-sans-pau-cin-hau|Noto Sans Pau Cin Hau|s|4
noto-sans-phags-pa|Noto Sans Phags Pa|s|4
noto-sans-phagspa|Noto Sans PhagsPa|s|4
noto-sans-phoenician|Noto Sans Phoenician|s|4
noto-sans-psalter-pahlavi|Noto Sans Psalter Pahlavi|s|4
noto-sans-rejang|Noto Sans Rejang|s|4
noto-sans-runic|Noto Sans Runic|s|4
noto-sans-samaritan|Noto Sans Samaritan|s|4
noto-sans-saurashtra|Noto Sans Saurashtra|s|4
noto-sans-sc|Noto Sans SC|s|123456789
noto-sans-sharada|Noto Sans Sharada|s|4
noto-sans-shavian|Noto Sans Shavian|s|4
noto-sans-siddham|Noto Sans Siddham|s|4
noto-sans-signwriting|Noto Sans SignWriting|s|4
noto-sans-sinhala|Noto Sans Sinhala|s|123456789
noto-sans-sogdian|Noto Sans Sogdian|s|4
noto-sans-sora-sompeng|Noto Sans Sora Sompeng|s|4567
noto-sans-soyombo|Noto Sans Soyombo|s|4
noto-sans-sundanese|Noto Sans Sundanese|s|4567
noto-sans-sunuwar|Noto Sans Sunuwar|s|4
noto-sans-syloti-nagri|Noto Sans Syloti Nagri|s|4
noto-sans-symbols|Noto Sans Symbols|s|123456789
noto-sans-symbols-2|Noto Sans Symbols 2|s|4
noto-sans-syriac|Noto Sans Syriac|s|123456789
noto-sans-syriac-eastern|Noto Sans Syriac Eastern|s|123456789
noto-sans-syriac-western|Noto Sans Syriac Western|s|123456789
noto-sans-tagalog|Noto Sans Tagalog|s|4
noto-sans-tagbanwa|Noto Sans Tagbanwa|s|4
noto-sans-tai-le|Noto Sans Tai Le|s|4
noto-sans-tai-tham|Noto Sans Tai Tham|s|4567
noto-sans-tai-viet|Noto Sans Tai Viet|s|4
noto-sans-takri|Noto Sans Takri|s|4
noto-sans-tamil|Noto Sans Tamil|s|123456789
noto-sans-tamil-supplement|Noto Sans Tamil Supplement|s|4
noto-sans-tangsa|Noto Sans Tangsa|s|4567
noto-sans-tc|Noto Sans TC|s|123456789
noto-sans-telugu|Noto Sans Telugu|s|123456789
noto-sans-thaana|Noto Sans Thaana|s|123456789
noto-sans-thai|Noto Sans Thai|s|123456789
noto-sans-thai-looped|Noto Sans Thai Looped|s|123456789
noto-sans-tifinagh|Noto Sans Tifinagh|s|4
noto-sans-tirhuta|Noto Sans Tirhuta|s|4
noto-sans-ugaritic|Noto Sans Ugaritic|s|4
noto-sans-vai|Noto Sans Vai|s|4
noto-sans-vithkuqi|Noto Sans Vithkuqi|s|4567
noto-sans-wancho|Noto Sans Wancho|s|4
noto-sans-warang-citi|Noto Sans Warang Citi|s|4
noto-sans-yi|Noto Sans Yi|s|4
noto-sans-zanabazar-square|Noto Sans Zanabazar Square|s|4
noto-serif|Noto Serif|f|123456789
noto-serif-ahom|Noto Serif Ahom|f|4
noto-serif-armenian|Noto Serif Armenian|f|123456789
noto-serif-balinese|Noto Serif Balinese|f|4
noto-serif-bengali|Noto Serif Bengali|f|123456789
noto-serif-devanagari|Noto Serif Devanagari|f|123456789
noto-serif-display|Noto Serif Display|d|123456789
noto-serif-dives-akuru|Noto Serif Dives Akuru|f|4
noto-serif-dogra|Noto Serif Dogra|f|4
noto-serif-ethiopic|Noto Serif Ethiopic|f|123456789
noto-serif-georgian|Noto Serif Georgian|f|123456789
noto-serif-grantha|Noto Serif Grantha|f|4
noto-serif-gujarati|Noto Serif Gujarati|f|123456789
noto-serif-gurmukhi|Noto Serif Gurmukhi|f|123456789
noto-serif-hebrew|Noto Serif Hebrew|f|123456789
noto-serif-hentaigana|Noto Serif Hentaigana|f|23456789
noto-serif-hk|Noto Serif HK|f|23456789
noto-serif-jp|Noto Serif JP|f|23456789
noto-serif-kannada|Noto Serif Kannada|f|123456789
noto-serif-khitan-small-script|Noto Serif Khitan Small Script|f|4
noto-serif-khmer|Noto Serif Khmer|f|123456789
noto-serif-khojki|Noto Serif Khojki|f|4567
noto-serif-kr|Noto Serif KR|f|23456789
noto-serif-lao|Noto Serif Lao|f|123456789
noto-serif-makasar|Noto Serif Makasar|f|4
noto-serif-malayalam|Noto Serif Malayalam|f|123456789
noto-serif-np-hmong|Noto Serif NP Hmong|f|4567
noto-serif-old-uyghur|Noto Serif Old Uyghur|f|4
noto-serif-oriya|Noto Serif Oriya|f|4567
noto-serif-ottoman-siyaq|Noto Serif Ottoman Siyaq|f|4
noto-serif-sc|Noto Serif SC|f|23456789
noto-serif-sinhala|Noto Serif Sinhala|f|123456789
noto-serif-tamil|Noto Serif Tamil|f|123456789
noto-serif-tangut|Noto Serif Tangut|f|4
noto-serif-tc|Noto Serif TC|f|23456789
noto-serif-telugu|Noto Serif Telugu|f|123456789
noto-serif-thai|Noto Serif Thai|f|123456789
noto-serif-tibetan|Noto Serif Tibetan|f|123456789
noto-serif-todhri|Noto Serif Todhri|f|4
noto-serif-toto|Noto Serif Toto|f|4567
noto-serif-vithkuqi|Noto Serif Vithkuqi|f|4567
noto-serif-yezidi|Noto Serif Yezidi|f|4567
noto-traditional-nushu|Noto Traditional Nushu|s|34567
noto-znamenny-musical-notation|Noto Znamenny Musical Notation|s|4
nova|Nova|m|123456789
nova-cut|Nova Cut|d|4
nova-flat|Nova Flat|d|4
nova-mono|Nova Mono|d|4
nova-oval|Nova Oval|d|4
nova-round|Nova Round|d|4
nova-script|Nova Script|d|4
nova-slim|Nova Slim|d|4
nova-square|Nova Square|d|4
nt-somic|NT Somic|s|4567
ntr|NTR|s|4
numans|Numans|s|4
nunito|Nunito|s|23456789
nunito-sans|Nunito Sans|s|23456789
nuosu-sil|Nuosu SIL|s|4
nyght-serif|Nyght Serif|f|34578
nyiakeng-puachue-hmong-future|Nyiakeng Puachue Hmong Future|d|4
nyiakeng-puachue-hmong-hand|Nyiakeng Puachue Hmong Hand|h|47
nyiakeng-puachue-hmong-pen|Nyiakeng Puachue Hmong Pen|h|4
nyiakeng-puachue-hmong-pixel-16|Nyiakeng Puachue Hmong Pixel 16|d|4
nyiakeng-puachue-hmong-pixel-8|Nyiakeng Puachue Hmong Pixel 8|d|4
oak-sans|Oak Sans|s|3456789
oakwood|Oakwood|f|47
oare-sans|Oare Sans|s|123456789
obvia|Obvia|s|123456789
obvia-mono|Obvia Mono|m|123456789
obvia-pixel-circle|Obvia Pixel Circle|d|4
obvia-pixel-grid|Obvia Pixel Grid|d|4
obvia-pixel-line|Obvia Pixel Line|d|4
obvia-pixel-square|Obvia Pixel Square|d|4
obvia-pixel-triangle|Obvia Pixel Triangle|d|4
octaeve-grotesk-a|Octaeve Grotesk A|s|3456789
ode-sans|Ode Sans|s|123456789
odibee-sans|Odibee Sans|d|4
odor-mean-chey|Odor Mean Chey|f|4
odra-sans|Odra Sans|s|3456789
offentlig-sans|Offentlig Sans|s|123456789
offside|Offside|d|4
ofl-sorts-mill-goudy-tt|OFL Sorts Mill Goudy TT|f|4
oi|Oi|d|4
ojuju|Ojuju|d|2345678
old-standard-tt|Old Standard TT|d|47
old-timey-code|Old Timey Code|m|34
old-timey-mono|Old Timey Mono|m|34
oldenburg|Oldenburg|d|4
ole|Ole|h|4
oleo-script|Oleo Script|d|47
oleo-script-swash-caps|Oleo Script Swash Caps|d|47
on-top|On Top|d|4
ondrelle|Ondrelle|f|4567
onest|Onest|s|123456789
onward|Onward|s|3467
oooh-baby|Oooh Baby|h|4
open-runde|Open Runde|s|4567
open-sans|Open Sans|s|345678
open-sans-condensed|Open Sans Condensed|s|37
open-sauce-one|Open Sauce One|s|3456789
open-sauce-sans|Open Sauce Sans|s|3456789
open-sauce-two|Open Sauce Two|s|3456789
opendyslexic|OpenDyslexic|s|47
openekkamai|OpenEkkamai|s|4
openekkamai-looped|OpenEkkamai Looped|s|4
openmono|OpenMono|m|123456789
openmono-kinky|OpenMono Kinky|m|123456789
optician-sans|Optician Sans|s|4
opus-one|Opus One|m|47
oraksil|Oraksil|d|8
oranienbaum|Oranienbaum|f|4
orbis|Orbis|s|347
orbit|Orbit|s|4
orbitron|Orbitron|d|456789
ordinal|Ordinal|s|4
oregano|Oregano|d|4
orelega-one|Orelega One|d|4
organize|Organize|s|123456789
orienta|Orienta|s|4
original-surfer|Original Surfer|d|4
orkun-form|Orkun Form|s|345678
orlo-mono|Orlo Mono|m|123456789
orlo-sans|Orlo Sans|s|123456789
ornith-sans|Ornith Sans|s|123456789
ortica-angular|Ortica Angular|f|7
ortica-linear|Ortica Linear|f|347
ostrich-sans|Ostrich Sans|d|3479
ostsatz-antrieb|Ostsatz Antrieb|d|4
ostsatz-bildfunk|Ostsatz Bildfunk|d|4
ostsatz-blitzlicht|Ostsatz Blitzlicht|d|4
ostsatz-buchkunst|Ostsatz Buchkunst|f|4
ostsatz-dessau|Ostsatz Dessau|d|4
ostsatz-duett|Ostsatz Duett|d|4
ostsatz-elfmeter|Ostsatz Elfmeter|d|4
ostsatz-export|Ostsatz Export|d|4
ostsatz-fanfare|Ostsatz Fanfare|d|4
ostsatz-fibel|Ostsatz Fibel|h|4
ostsatz-flugplan|Ostsatz Flugplan|d|4
ostsatz-foyer|Ostsatz Foyer|d|4
ostsatz-gegenstrom|Ostsatz Gegenstrom|d|4
ostsatz-glanz|Ostsatz Glanz|d|4
ostsatz-gravur|Ostsatz Gravur|d|4
ostsatz-kaufhalle|Ostsatz Kaufhalle|h|4
ostsatz-kiste|Ostsatz Kiste|d|4
ostsatz-klause|Ostsatz Klause|d|4
ostsatz-konfekt|Ostsatz Konfekt|d|4
ostsatz-kraftwerk|Ostsatz Kraftwerk|d|4
ostsatz-lausitz|Ostsatz Lausitz|d|4
ostsatz-lesesaal|Ostsatz Lesesaal|s|4
ostsatz-leuchtpunkt|Ostsatz Leuchtpunkt|m|4
ostsatz-leuchtreklame|Ostsatz Leuchtreklame|d|4
ostsatz-lichtspiel|Ostsatz Lichtspiel|d|4
ostsatz-luftsprung|Ostsatz Luftsprung|d|4
ostsatz-masche|Ostsatz Masche|d|4
ostsatz-mehrspur|Ostsatz Mehrspur|d|4
ostsatz-messwarte|Ostsatz Messwarte|m|4
ostsatz-messzahl|Ostsatz Messzahl|d|4
ostsatz-raster-80|Ostsatz Raster 80|m|4
ostsatz-register|Ostsatz Register|s|4
ostsatz-reigen|Ostsatz Reigen|d|4
ostsatz-rennbahn|Ostsatz Rennbahn|d|4
ostsatz-saison|Ostsatz Saison|d|4
ostsatz-schlaghose|Ostsatz Schlaghose|d|4
ostsatz-seebad|Ostsatz Seebad|d|4
ostsatz-solist|Ostsatz Solist|d|4
ostsatz-stahlbau|Ostsatz Stahlbau|d|4
ostsatz-stellwerk|Ostsatz Stellwerk|m|4
ostsatz-tanzabend|Ostsatz Tanzabend|d|4
ostsatz-trickfilm|Ostsatz Trickfilm|d|4
ostsatz-typenrad|Ostsatz Typenrad|m|4
ostsatz-vorschub|Ostsatz Vorschub|m|4
ostsatz-wegweiser|Ostsatz Wegweiser|s|4567
ostsatz-welle|Ostsatz Welle|d|4
ostsatz-wertzeichen|Ostsatz Wertzeichen|d|4
ostsatz-zielfilm|Ostsatz Zielfilm|d|4
ostsatz-zuglauf|Ostsatz Zuglauf|d|4
ostsatz-zwinger|Ostsatz Zwinger|d|4
oswald|Oswald|s|234567
otomanopee-one|Otomanopee One|s|4
outfit|Outfit|s|123456789
over-the-rainbow|Over the Rainbow|d|4
overlock|Overlock|d|479
overlock-sc|Overlock SC|d|4
overlook|Overlook|s|47
overpass|Overpass|s|123456789
overpass-mono|Overpass Mono|m|34567
overused-grotesk|Overused Grotesk|s|3456789
ovo|Ovo|f|4
oxanium|Oxanium|d|2345678
oxygen|Oxygen|s|347
oxygen-mono|Oxygen Mono|m|4
pacifico|Pacifico|h|4
padauk|Padauk|s|47
padyakke-expanded-one|Padyakke Expanded One|d|4
palandisplay|Palandisplay|d|4
palanquin|Palanquin|s|1234567
palanquin-dark|Palanquin Dark|d|4567
palette-mosaic|Palette Mosaic|d|4
panamera|Panamera|s|123456789
panamericana|Panamericana|d|4
pancake-mono|Pancake Mono|m|345678
pancake-sans|Pancake Sans|s|345678
pandai-junior|Pandai Junior|s|34567
pandion-petrarca|Pandion Petrarca|f|4
pangolin|Pangolin|h|4
panighiant|Panighianț|h|4
paper-mono|Paper Mono|m|12345678
paperf|Paperf|s|345678
paprika|Paprika|d|4
parastoo|Parastoo|f|4567
parisienne|Parisienne|h|4
parithi-earth|Parithi Earth|h|4
parix|Parix|f|4
parkinsans|Parkinsans|s|345678
parleytum|Parleytum|s|12345678
parma|Parma|f|479
parsi-matn|Parsi Matn|f|47
parsi-nevis|Parsi Nevis|f|47
passero-one|Passero One|d|4
passion-one|Passion One|d|479
passions-conflict|Passions Conflict|d|4
pathway-extreme|Pathway Extreme|s|123456789
pathway-gothic-one|Pathway Gothic One|s|4
patrick-hand|Patrick Hand|h|4
patrick-hand-sc|Patrick Hand SC|h|4
pattaya|Pattaya|d|4
patua-one|Patua One|d|4
pauschal|Pauschal|s|23456
pavanam|Pavanam|s|4
paytone-one|Paytone One|d|4
peace-sans|Peace Sans|d|4
peachtree|Peachtree|f|34679
pear-sans|Pear Sans|s|1234567
peddana|Peddana|f|4
pelicula|Pelicula|d|5
penmark|Penmark|h|47
pennstander|Pennstander|h|123456789
pentas-meong-seru|Pentas Meong Seru|s|23456789
pentas-meong-seru-sc|Pentas Meong Seru SC|s|23456789
peralta|Peralta|d|4
permanent-marker|Permanent Marker|h|4
perun|Perun|s|1234567
petemoss|Petemoss|d|4
petit-formal-script|Petit Formal Script|d|4
petricor|Petricor|h|123456789
petricor-caligrafia|Petricor Caligrafia|h|123456
petrona|Petrona|f|123456789
philosopher|Philosopher|s|47
phudu|Phudu|d|3456789
piazzolla|Piazzolla|d|123456789
picks-display|Picks Display|d|456789
piedra|Piedra|d|4
pinyin|pinyin|h|4
pinyon-script|Pinyon Script|d|4
pirata-one|Pirata One|d|4
pitagon-sans|Pitagon Sans|d|456789
pitagon-sans-mono|Pitagon Sans Mono|m|12345678
pitagon-sans-text|Pitagon Sans Text|s|2345678
pitagon-serif|Pitagon Serif|f|123456789
pitlane|Pitlane|s|347
pix-cyrillic|Pix Cyrillic|d|5
pixel-code|Pixel Code|m|123456789
pixel12x10|Pixel12x10|d|5
pixel12x10-mono|Pixel12x10 Mono|m|5
pixelify-sans|Pixelify Sans|d|4567
pixellari|Pixellari|d|5
plainly|Plainly|s|4
planetaire-mono-text|Planetaire Mono Text|m|45678
plaster|Plaster|d|4
platypi|Platypi|f|345678
play|Play|d|47
playball|Playball|d|4
playfair|Playfair|d|3456789
playfair-display|Playfair Display|d|456789
playfair-display-sc|Playfair Display SC|f|479
playpen-sans|Playpen Sans|h|12345678
playpen-sans-arabic|Playpen Sans Arabic|h|12345678
playpen-sans-deva|Playpen Sans Deva|h|12345678
playpen-sans-hebrew|Playpen Sans Hebrew|h|12345678
playpen-sans-thai|Playpen Sans Thai|h|12345678
playwrite-ar|Playwrite AR|h|1234
playwrite-ar-guides|Playwrite AR Guides|h|4
playwrite-at|Playwrite AT|h|1234
playwrite-at-guides|Playwrite AT Guides|h|4
playwrite-au-nsw|Playwrite AU NSW|h|1234
playwrite-au-nsw-guides|Playwrite AU NSW Guides|h|4
playwrite-au-qld|Playwrite AU QLD|h|1234
playwrite-au-qld-guides|Playwrite AU QLD Guides|h|4
playwrite-au-sa|Playwrite AU SA|h|1234
playwrite-au-sa-guides|Playwrite AU SA Guides|h|4
playwrite-au-tas|Playwrite AU TAS|h|1234
playwrite-au-tas-guides|Playwrite AU TAS Guides|h|4
playwrite-au-vic|Playwrite AU VIC|h|1234
playwrite-au-vic-guides|Playwrite AU VIC Guides|h|4
playwrite-be-vlg|Playwrite BE VLG|h|1234
playwrite-be-vlg-guides|Playwrite BE VLG Guides|h|4
playwrite-be-wal|Playwrite BE WAL|h|1234
playwrite-be-wal-guides|Playwrite BE WAL Guides|h|4
playwrite-br|Playwrite BR|h|1234
playwrite-br-guides|Playwrite BR Guides|h|4
playwrite-ca|Playwrite CA|h|1234
playwrite-ca-guides|Playwrite CA Guides|h|4
playwrite-cl|Playwrite CL|h|1234
playwrite-cl-guides|Playwrite CL Guides|h|4
playwrite-co|Playwrite CO|h|1234
playwrite-co-guides|Playwrite CO Guides|h|4
playwrite-cu|Playwrite CU|h|1234
playwrite-cu-guides|Playwrite CU Guides|h|4
playwrite-cz|Playwrite CZ|h|1234
playwrite-cz-guides|Playwrite CZ Guides|h|4
playwrite-de-grund|Playwrite DE Grund|h|1234
playwrite-de-grund-guides|Playwrite DE Grund Guides|h|4
playwrite-de-la|Playwrite DE LA|h|1234
playwrite-de-la-guides|Playwrite DE LA Guides|h|4
playwrite-de-sas|Playwrite DE SAS|h|1234
playwrite-de-sas-guides|Playwrite DE SAS Guides|h|4
playwrite-de-va|Playwrite DE VA|h|1234
playwrite-de-va-guides|Playwrite DE VA Guides|h|4
playwrite-dk-loopet|Playwrite DK Loopet|h|1234
playwrite-dk-loopet-guides|Playwrite DK Loopet Guides|h|4
playwrite-dk-uloopet|Playwrite DK Uloopet|h|1234
playwrite-dk-uloopet-guides|Playwrite DK Uloopet Guides|h|4
playwrite-es|Playwrite ES|h|1234
playwrite-es-deco|Playwrite ES Deco|h|1234
playwrite-es-deco-guides|Playwrite ES Deco Guides|h|4
playwrite-es-guides|Playwrite ES Guides|h|4
playwrite-fr-moderne|Playwrite FR Moderne|h|1234
playwrite-fr-moderne-guides|Playwrite FR Moderne Guides|h|4
playwrite-fr-trad|Playwrite FR Trad|h|1234
playwrite-fr-trad-guides|Playwrite FR Trad Guides|h|4
playwrite-gb-j|Playwrite GB J|h|1234
playwrite-gb-j-guides|Playwrite GB J Guides|h|4
playwrite-gb-s|Playwrite GB S|h|1234
playwrite-gb-s-guides|Playwrite GB S Guides|h|4
playwrite-hr|Playwrite HR|h|1234
playwrite-hr-guides|Playwrite HR Guides|h|4
playwrite-hr-lijeva|Playwrite HR Lijeva|h|1234
playwrite-hr-lijeva-guides|Playwrite HR Lijeva Guides|h|4
playwrite-hu|Playwrite HU|h|1234
playwrite-hu-guides|Playwrite HU Guides|h|4
playwrite-id|Playwrite ID|h|1234
playwrite-id-guides|Playwrite ID Guides|h|4
playwrite-ie|Playwrite IE|h|1234
playwrite-ie-guides|Playwrite IE Guides|h|4
playwrite-in|Playwrite IN|h|1234
playwrite-in-guides|Playwrite IN Guides|h|4
playwrite-is|Playwrite IS|h|1234
playwrite-is-guides|Playwrite IS Guides|h|4
playwrite-it-moderna|Playwrite IT Moderna|h|1234
playwrite-it-moderna-guides|Playwrite IT Moderna Guides|h|4
playwrite-it-trad|Playwrite IT Trad|h|1234
playwrite-it-trad-guides|Playwrite IT Trad Guides|h|4
playwrite-mx|Playwrite MX|h|1234
playwrite-mx-guides|Playwrite MX Guides|h|4
playwrite-ng-modern|Playwrite NG Modern|h|1234
playwrite-ng-modern-guides|Playwrite NG Modern Guides|h|4
playwrite-nl|Playwrite NL|h|1234
playwrite-nl-guides|Playwrite NL Guides|h|4
playwrite-no|Playwrite NO|h|1234
playwrite-no-guides|Playwrite NO Guides|h|4
playwrite-nz|Playwrite NZ|h|1234
playwrite-nz-basic|Playwrite NZ Basic|h|1234
playwrite-nz-basic-guides|Playwrite NZ Basic Guides|h|4
playwrite-nz-guides|Playwrite NZ Guides|h|4
playwrite-pe|Playwrite PE|h|1234
playwrite-pe-guides|Playwrite PE Guides|h|4
playwrite-pl|Playwrite PL|h|1234
playwrite-pl-guides|Playwrite PL Guides|h|4
playwrite-pt|Playwrite PT|h|1234
playwrite-pt-guides|Playwrite PT Guides|h|4
playwrite-ro|Playwrite RO|h|1234
playwrite-ro-guides|Playwrite RO Guides|h|4
playwrite-sk|Playwrite SK|h|1234
playwrite-sk-guides|Playwrite SK Guides|h|4
playwrite-tz|Playwrite TZ|h|1234
playwrite-tz-guides|Playwrite TZ Guides|h|4
playwrite-us-modern|Playwrite US Modern|h|1234
playwrite-us-modern-guides|Playwrite US Modern Guides|h|4
playwrite-us-trad|Playwrite US Trad|h|1234
playwrite-us-trad-guides|Playwrite US Trad Guides|h|4
playwrite-vn|Playwrite VN|h|1234
playwrite-vn-guides|Playwrite VN Guides|h|4
playwrite-za|Playwrite ZA|h|1234
playwrite-za-guides|Playwrite ZA Guides|h|4
pliant|Pliant|s|123456789
plus-jakarta-sans|Plus Jakarta Sans|s|2345678
pochaevsk|Pochaevsk|d|4
pocketgull|PocketGull|s|123456789
pocketgull-inline|PocketGull Inline|d|4
pocketgull-mono|PocketGull Mono|m|47
pocketgull-slab|PocketGull Slab|f|47
podkova|Podkova|d|45678
poetsen-one|Poetsen One|d|4
poiret-one|Poiret One|d|4
pollen|Pollen|s|4567
poller-one|Poller One|d|4
poltawski-nowy|Poltawski Nowy|f|4567
poly|Poly|f|4
pomorsky|Pomorsky|d|4
pompiere|Pompiere|d|4
ponnala|Ponnala|d|4
ponomar|Ponomar|d|4
pontano-sans|Pontano Sans|s|34567
poor-story|Poor Story|d|4
poppins|Poppins|s|123456789
port-lligat-sans|Port Lligat Sans|d|4
port-lligat-slab|Port Lligat Slab|d|4
porter-sans-block|Porter Sans Block|d|4
porto-faifo-mono|Porto Faifo Mono|m|45
porto-faifo-sans|Porto Faifo Sans|s|3456789
potta-one|Potta One|d|4
pow-grotesk|Pow Grotesk|s|34567
pragati-narrow|Pragati Narrow|s|47
pragmasevka|Pragmasevka|m|47
praise|Praise|d|4
prata|Prata|d|4
preahvihear|Preahvihear|d|4
press-start-2p|Press Start 2P|d|4
pretendard|Pretendard|s|123456789
pretendard-gov|Pretendard GOV|s|123456789
pretendard-jp|Pretendard JP|s|123456789
pretendard-std|Pretendard Std|s|123456789
pridi|Pridi|d|234567
princess-sofia|Princess Sofia|d|4
printline|Printline|d|123456789
prociono|Prociono|d|4
prodigy-sans|Prodigy Sans|s|123456789
profontiix|ProFontIIx|m|4
profontwindows|ProFontWindows|m|4
prompt|Prompt|s|123456789
prosto-one|Prosto One|d|4
protest-guerrilla|Protest Guerrilla|d|4
protest-revolution|Protest Revolution|d|4
protest-riot|Protest Riot|d|4
protest-strike|Protest Strike|d|4
proxy-mono|Proxy Mono|m|123456789
proza-libre|Proza Libre|s|45678
pt-mono|PT Mono|m|4
pt-sans|PT Sans|s|47
pt-sans-caption|PT Sans Caption|s|47
pt-sans-narrow|PT Sans Narrow|s|47
pt-serif|PT Serif|f|47
pt-serif-caption|PT Serif Caption|f|4
ptolemy|Ptolemy|f|4
public-sans|Public Sans|s|123456789
publica-ignominia|Publica Ignominia|s|123456789
puffy|Puffy|d|4
punctum|Punctum|d|123456789
punk-nova|Punk Nova|d|47
puppies-play|Puppies Play|d|4
puritan|Puritan|s|47
purple-purse|Purple Purse|d|4
pushster|Pushster|d|4
qahiri|Qahiri|s|4
qazaq-mono|Qazaq Mono|m|47
qesper-display|Qesper Display|d|4
qiuyeyuanti-16|QiuYeYuanTi 16|d|4
quaerite-regnum-dei|Quaerite Regnum Dei|d|4
quando|Quando|d|4
quantico|Quantico|d|47
quantum|Quantum|d|47
quarry|Quarry|f|47
quarry-condensed|Quarry Condensed|f|47
quarry-digger|Quarry Digger|d|4
quarry-extra-bold|Quarry Extra Bold|f|8
quarry-light|Quarry Light|f|4
quarry-nova|Quarry Nova|f|3478
quasar|Quasar|s|123456789
quattrocento|Quattrocento|d|47
quattrocento-sans|Quattrocento Sans|s|47
questrial|Questrial|s|4
quicksand|Quicksand|s|34567
quintessential|Quintessential|d|4
quixotic-seven|Quixotic Seven|d|34567
qwigley|Qwigley|d|4
qwitcher-grypen|Qwitcher Grypen|d|47
qyrandar|Qyrandar|s|123456789
racing-sans-one|Racing Sans One|d|4
rack-kufi|Rack Kufi|d|4
radio-canada|Radio Canada|s|34567
radio-canada-big|Radio Canada Big|s|4567
radley|Radley|d|4
raidynas-pixel|Raidynas Pixel|d|4
rajdhani|Rajdhani|s|34567
rakkas|Rakkas|d|4
raleway|Raleway|s|123456789
raleway-dots|Raleway Dots|d|4
ramabhadra|Ramabhadra|s|4
ramaraja|Ramaraja|f|4
rambla|Rambla|s|47
rammetto-one|Rammetto One|d|4
rampart-one|Rampart One|d|4
ramsina|Ramsina|f|4
ramz-mono|Ramz Mono|m|34567
ranchers|Ranchers|d|4
rancho|Rancho|d|4
ranga|Ranga|d|47
rapidarrows|RapidArrows|h|4
rasa|Rasa|d|34567
rationale|Rationale|d|4
raveo|Raveo|s|3456789
ravi-prakash|Ravi Prakash|d|4
readex-mono|Readex Mono|m|47
readex-mono-wide|Readex Mono Wide|m|47
readex-pro|Readex Pro|s|234567
readout|Readout|d|123456789
recursive|Recursive|s|3456789
red-hat-display|Red Hat Display|d|3456789
red-hat-mono|Red Hat Mono|m|34567
red-hat-text|Red Hat Text|s|34567
red-rose|Red Rose|d|34567
redacted|Redacted|d|4
redacted-script|Redacted Script|d|347
redaction|Redaction|f|47
redaction-10|Redaction 10|f|47
redaction-100|Redaction 100|d|47
redaction-20|Redaction 20|f|47
redaction-35|Redaction 35|d|47
redaction-50|Redaction 50|d|47
redaction-70|Redaction 70|d|47
reddit-mono|Reddit Mono|m|23456789
reddit-sans|Reddit Sans|s|23456789
reddit-sans-condensed|Reddit Sans Condensed|s|23456789
redressed|Redressed|d|4
reem-kufi|Reem Kufi|s|4567
reem-kufi-fun|Reem Kufi Fun|s|4567
reem-kufi-ink|Reem Kufi Ink|s|4
reenie-beanie|Reenie Beanie|d|4
reggae-one|Reggae One|d|4
reglo|Reglo|s|7
rem|REM|s|123456789
remedy-sans|Remedy Sans|s|3467
remedy-sans-ui|Remedy Sans UI|s|3467
rethink-sans|Rethink Sans|s|45678
retro-pixel-arcade|Retro Pixel Arcade|d|4
retro-pixel-cute-mono|Retro Pixel Cute Mono|d|4
retro-pixel-cute-prop|Retro Pixel Cute Prop|d|4
retro-pixel-petty-5h|Retro Pixel Petty 5H|d|4
retro-pixel-petty-5x5|Retro Pixel Petty 5x5|d|4
retro-pixel-thick|Retro Pixel Thick|d|7
revalia|Revalia|d|4
rhodium-libre|Rhodium Libre|d|4
ribes|Ribes|d|249
ribeye|Ribeye|d|4
ribeye-marrow|Ribeye Marrow|d|4
righteous|Righteous|d|4
risestarhand|RiseStarHand|h|346
risque|Risque|d|4
rit-rachana|RIT Rachana|f|47
road-rage|Road Rage|d|4
roboto|Roboto|s|123456789
roboto-condensed|Roboto Condensed|s|123456789
roboto-flex|Roboto Flex|s|123456789
roboto-mono|Roboto Mono|m|1234567
roboto-serif|Roboto Serif|f|123456789
roboto-slab|Roboto Slab|f|123456789
rochester|Rochester|d|4
rochona|Rochona|s|47
rock-3d|Rock 3D|d|4
rock-salt|Rock Salt|d|4
rocknroll-one|RocknRoll One|s|4
rokkitt|Rokkitt|f|123456789
romanesco|Romanesco|h|4
rondel|Rondel|d|4
rondel-coin|Rondel Coin|d|4
rondel-ring|Rondel Ring|d|4
ronzino|Ronzino|s|457
ropa-sans|Ropa Sans|s|4
rosario|Rosario|s|34567
rosarivo|Rosarivo|h|4
roshnai|Roshnai|h|4567
roshnai-jadeed|Roshnai Jadeed|s|123456789
roshnai-surkhi|Roshnai Surkhi|d|456789
rot|Rot|f|4
rouge-script|Rouge Script|d|4
round-pegs|Round Pegs|d|4
roundo|Roundo|s|34567
route-159|Route 159|s|3467
rowdies|Rowdies|d|347
rozha-one|Rozha One|d|4
rubik|Rubik|s|3456789
rubik-80s-fade|Rubik 80s Fade|d|4
rubik-beastly|Rubik Beastly|d|4
rubik-broken-fax|Rubik Broken Fax|d|4
rubik-bubbles|Rubik Bubbles|d|4
rubik-burned|Rubik Burned|d|4
rubik-dirt|Rubik Dirt|d|4
rubik-distressed|Rubik Distressed|d|4
rubik-doodle-shadow|Rubik Doodle Shadow|d|4
rubik-doodle-triangles|Rubik Doodle Triangles|d|4
rubik-gemstones|Rubik Gemstones|d|4
rubik-glitch|Rubik Glitch|d|4
rubik-glitch-pop|Rubik Glitch Pop|d|4
rubik-iso|Rubik Iso|d|4
rubik-lines|Rubik Lines|d|4
rubik-maps|Rubik Maps|d|4
rubik-marker-hatch|Rubik Marker Hatch|d|4
rubik-maze|Rubik Maze|d|4
rubik-microbe|Rubik Microbe|d|4
rubik-mono-one|Rubik Mono One|m|4
rubik-moonrocks|Rubik Moonrocks|d|4
rubik-one|Rubik One|d|4
rubik-pixels|Rubik Pixels|d|4
rubik-puddles|Rubik Puddles|d|4
rubik-scribble|Rubik Scribble|d|4
rubik-spray-paint|Rubik Spray Paint|d|4
rubik-storm|Rubik Storm|d|4
rubik-vinyl|Rubik Vinyl|d|4
rubik-wet-paint|Rubik Wet Paint|d|4
ruda|Ruda|d|456789
rufina|Rufina|d|47
ruge-boogie|Ruge Boogie|d|4
ruh|RUH|d|4
ruluko|Ruluko|s|4
rum-raisin|Rum Raisin|d|4
runic-lcd|Runic LCD|m|47
runion-basic|Runion Basic|m|4
runion-neo|Runion Neo|d|34567
runion-simplex|Runion Simplex|m|34567
runtti|Runtti|d|4
rusch|Rusch|f|4
ruslan-display|Ruslan Display|d|4
russo-one|Russo One|d|4
ruthenium-sans|Ruthenium Sans|s|34567
ruthie|Ruthie|d|4
ruwudu|Ruwudu|f|4567
rye|Rye|d|4
sacramento|Sacramento|d|4
saddha|Saddha|f|45678
saemuelle-serif-texte|Sæmuelle Serif Texte|f|4
saemuelle-serif-titre|Sæmuelle Serif Titre|f|4
sagitta|Sagitta|d|4
saguna-mono|Saguna Mono|m|34567
sahitya|Sahitya|f|47
sahl-naskh|Sahl Naskh|f|47
sail|Sail|d|4
saira|Saira|d|123456789
saira-condensed|Saira Condensed|s|123456789
saira-extra-condensed|Saira Extra Condensed|d|123456789
saira-semi-condensed|Saira Semi Condensed|d|123456789
saira-stencil|Saira Stencil|d|123456789
saira-stencil-one|Saira Stencil One|d|4
salsa|Salsa|d|4
sanchez|Sanchez|f|4
sancreek|Sancreek|d|4
sankofa-display|Sankofa Display|s|4
sans-normalcy|Sans Normalcy|s|7
sansation|Sansation|s|347
sansita|Sansita|s|4789
sansita-one|Sansita One|d|4
sansita-swashed|Sansita Swashed|d|3456789
sao-mai-tap-viet|Sao Mai Tap Viet|h|47
sao-mai-tap-viet-net-dut|Sao Mai Tap Viet Net Dut|h|4
sarabun|Sarabun|d|12345678
sarala|Sarala|d|47
sarasa-gothic-j|Sarasa Gothic J|s|23467
sarasa-gothic-sc|Sarasa Gothic SC|s|23467
sarina|Sarina|d|4
sarpanch|Sarpanch|d|456789
sassy-frass|Sassy Frass|d|4
satisfy|Satisfy|d|4
savate|Savate|d|23456789
sawarabi-gothic|Sawarabi Gothic|s|4
sawarabi-mincho|Sawarabi Mincho|f|4
sawtooth|Sawtooth|s|47
scada|Scada|s|47
scarlett|Scarlett|h|4
scheherazade|Scheherazade|f|47
scheherazade-new|Scheherazade New|f|4567
schibsted-grotesk|Schibsted Grotesk|s|456789
schoolbell|Schoolbell|h|4
schoonsquare|SchoonSquare|d|4
science-gothic|Science Gothic|s|123456789
scope-one|Scope One|f|4
scoutie-sans|Scoutie Sans|s|2345678
scrawl|Scrawl|h|4
scripbook|Scripbook|d|4
scrivi|Scrivi|h|4
seaweed-script|Seaweed Script|d|4
secuela|Secuela|s|345678
secular-one|Secular One|s|4
sedan|Sedan|d|4
sedan-sc|Sedan SC|d|4
sedgwick-ave|Sedgwick Ave|h|4
sedgwick-ave-display|Sedgwick Ave Display|d|4
seela|Seela|f|45678
segment|Segment|d|4
seiden-sans|Seiden Sans|s|347
sekil|Sekil|d|4
sekuya|Sekuya|d|4
selawik|Selawik|s|3467
semokkol|Semokkol|d|37
sen|Sen|s|45678
send-flowers|Send Flowers|d|4
senklot|Senklot|s|345678
seraphine|Seraphine|h|4
sergamon|Sergamon|m|4
sero-serif|Sero Serif|f|123456789
server-mono|Server Mono|m|4
sevillana|Sevillana|d|4
sewaka-display|Sewaka Display|d|4
sewaka-sans|Sewaka Sans|s|4678
seymour-one|Seymour One|d|4
shadows-into-light|Shadows Into Light|d|4
shadows-into-light-two|Shadows Into Light Two|d|4
shafarik|Shafarik|d|4
shaidur|Shaidur|d|4
shalimar|Shalimar|d|4
shalymenov-block|Shalymenov Block|d|3478
shantell-sans|Shantell Sans|d|345678
shanti|Shanti|s|4
share|Share|s|47
share-tech|Share Tech|d|4
share-tech-mono|Share Tech Mono|m|4
shearim|Shearim|d|4
shelf-serif|Shelf Serif|f|34567
shimati|Shimati|s|45678
shippori-antique|Shippori Antique|s|4
shippori-antique-b1|Shippori Antique B1|s|4
shippori-mincho|Shippori Mincho|f|45678
shippori-mincho-b1|Shippori Mincho B1|f|45678
shizuru|Shizuru|d|4
shojumaru|Shojumaru|d|4
short-stack|Short Stack|h|4
shrikhand|Shrikhand|d|4
siglo|Siglo|s|123456789
sigmar|Sigmar|d|4
sigmar-one|Sigmar One|d|4
signika|Signika|s|34567
signika-negative|Signika Negative|s|34567
signika-negative-sc|Signika Negative SC|s|3467
signika-sc|Signika SC|s|34567
siilvik|Siilvik|s|47
silent-way|Silent Way|s|345678
silkscreen|Silkscreen|d|47
siltteugi|Siltteugi|d|3
simonetta|Simonetta|d|49
simplex-sans|Simplex Sans|d|4
sinistre|Sinistre|d|456789
sintony|Sintony|d|47
siren-and-sailor|Siren and Sailor|f|4
sirin-stencil|Sirin Stencil|d|4
sirivennela|Sirivennela|d|4
sistype|Sistype|s|47
sitara|Sitara|f|47
sitelen-seli-kiwen-asuki|sitelen seli kiwen asuki|h|4
six-caps|Six Caps|d|4
sixrow|Sixrow|d|12345678
sixrow-mono|Sixrow Mono|m|12345678
sixtyfour|Sixtyfour|d|4
sixtyfour-convergence|Sixtyfour Convergence|d|4
skate-blade|Skate blade|d|4
skranji|Skranji|d|47
slabmod|SlabMod|f|4
slabo-13px|Slabo 13px|f|4
slabo-27px|Slabo 27px|f|4
slackey|Slackey|d|4
slackside-one|Slackside One|d|4
slanter|Slanter|d|4
sleet-mono|Sleet Mono|m|47
sligoil|Sligoil|m|1
smiley-sans|Smiley Sans|s|4
smokum|Smokum|d|4
smooch|Smooch|d|4
smooch-sans|Smooch Sans|d|123456789
smythe|Smythe|d|4
sn-pro|SN Pro|s|23456789
snark|Snark|h|4
sniglet|Sniglet|d|48
snippet|Snippet|s|4
snowburst-one|Snowburst One|d|4
snug-mono|Snug Mono|m|2345678
sofadi-one|Sofadi One|d|4
sofia|Sofia|h|4
sofia-sans|Sofia Sans|s|123456789
sofia-sans-condensed|Sofia Sans Condensed|s|123456789
sofia-sans-extra-condensed|Sofia Sans Extra Condensed|s|123456789
sofia-sans-semi-condensed|Sofia Sans Semi Condensed|s|123456789
soharab|Soharab|h|123456789
solitreo|Solitreo|h|4
solitus|Solitus|s|4
solvik|Solvik|s|2346789
solway|Solway|f|34578
sometype-mono|Sometype Mono|m|4567
sono|Sono|m|2345678
sonsie-one|Sonsie One|d|4
sora|Sora|s|12345678
sorena|Sorena|d|4
sorena-fanum|SorenaFanum|d|4
sorts-mill-goudy|Sorts Mill Goudy|f|4
sotdae|Sotdae|d|5
soufflet-vert|Soufflet Vert|f|4
sour-gummy|Sour Gummy|d|123456789
source-code-pro|Source Code Pro|m|23456789
source-han-sans-vf|Source Han Sans VF|s|3456789
source-han-serif-vf|Source Han Serif VF|f|3456789
source-sans-3|Source Sans 3|s|23456789
source-sans-pro|Source Sans Pro|s|234679
source-serif-4|Source Serif 4|f|23456789
source-serif-pro|Source Serif Pro|f|234679
sovershenen-jiest|Sovershenen Jiest|s|234567
space-grotesk|Space Grotesk|s|34567
space-grotesk-fa|Space Grotesk FA|s|34567
space-mono|Space Mono|m|47
spartan|Spartan|s|123456789
special-elite|Special Elite|d|4
special-gothic|Special Gothic|s|4567
special-gothic-condensed-one|Special Gothic Condensed One|s|4
special-gothic-expanded-one|Special Gothic Expanded One|s|4
spectral|Spectral|f|2345678
spectral-sc|Spectral SC|f|2345678
spicy-rice|Spicy Rice|d|4
spinnaker|Spinnaker|d|4
spira|Spira|f|4
spirax|Spirax|d|4
splash|Splash|d|4
splentinex|Splentinex|f|47
spline-sans|Spline Sans|s|34567
spline-sans-mono|Spline Sans Mono|m|34567
sporting-grotesque|Sporting Grotesque|s|47
sprat|Sprat|f|12
springald|Springald|s|47
spritulo|Spritulo|h|4
squada-one|Squada One|d|4
square-bot-sans|Square Bot Sans|s|23456789
square-peg|Square Peg|d|4
sree-krushnadevaraya|Sree Krushnadevaraya|f|4
sriracha|Sriracha|d|4
srisakdi|Srisakdi|d|47
st-martin|St. Martin|d|23469
staatliches|Staatliches|d|4
stack-sans-headline|Stack Sans Headline|s|234567
stack-sans-notch|Stack Sans Notch|d|234567
stack-sans-text|Stack Sans Text|s|234567
stalemate|Stalemate|d|4
stalinist-one|Stalinist One|d|4
stardos-stencil|Stardos Stencil|d|47
steel|Steel|d|4
stelzer|Stelzer|f|47
stenodisplay-classic|Stenodisplay Classic|d|4
stenodisplay-classic-blank|Stenodisplay Classic Blank|d|4
stenodisplay-classic-large|Stenodisplay Classic Large|d|4
stenodisplay-classic-medium|Stenodisplay Classic Medium|d|4
stenodisplay-square|Stenodisplay Square|d|4
stenodisplay-square-blank|Stenodisplay Square Blank|d|4
stenodisplay-square-large|Stenodisplay Square Large|d|4
stenodisplay-square-medium|Stenodisplay Square Medium|d|4
stenodisplay-wide|Stenodisplay Wide|d|4
stenodisplay-wide-blank|Stenodisplay Wide Blank|d|4
stenodisplay-wide-large|Stenodisplay Wide Large|d|4
stenodisplay-wide-medium|Stenodisplay Wide Medium|d|4
stick|Stick|d|4
stick-no-bills|Stick No Bills|d|2345678
stikine|Stikine|s|47
stikine-display|Stikine Display|d|47
stint-ultra-condensed|Stint Ultra Condensed|d|4
stint-ultra-expanded|Stint Ultra Expanded|d|4
stix-two-text|STIX Two Text|f|4567
stoke|Stoke|d|34
story-script|Story Script|d|4
strait|Strait|d|4
strichpunkt-sans|Strichpunkt Sans|s|456789
strong|Strong|d|4
stykhiia-text|Stykhiia Text|s|4
style-script|Style Script|d|4
sudo|Sudo|m|234567
sudo-ui|Sudo UI|s|234567
sue-ellen-francisco|Sue Ellen Francisco|d|4
suez-one|Suez One|d|4
suginami-sans|Suginami Sans|d|7
suhgung-11|Suhgung 11|d|47
suhgung-12|Suhgung 12|d|47
suhgung-14|Suhgung 14|d|47
suhgung-16|Suhgung 16|d|47
suhgung-18|Suhgung 18|d|47
suhgung-24|Suhgung 24|d|47
suhgung-mono-11|Suhgung Mono 11|d|47
suhgung-mono-12|Suhgung Mono 12|d|47
suhgung-mono-14|Suhgung Mono 14|d|47
suhgung-mono-16|Suhgung Mono 16|d|47
suhgung-mono-18|Suhgung Mono 18|d|47
suhgung-mono-24|Suhgung Mono 24|d|47
suit|SUIT|s|123456789
sulphur-point|Sulphur Point|s|347
sumana|Sumana|f|47
sun-serif|Sun Serif|f|4567
sunny-marker|Sunny Marker|h|34567
sunshiney|Sunshiney|h|4
supermercado-one|Supermercado One|d|4
sura|Sura|f|47
suranna|Suranna|f|4
suravaram|Suravaram|f|4
suse|SUSE|s|123456789
suse-mono|SUSE Mono|s|12345678
sutasoma|Sutasoma|s|2345678
sutra-mono|Sutra Mono|m|347
suwannaphum|Suwannaphum|f|13479
swanky-and-moo-moo|Swanky and Moo Moo|h|4
sweynheim-and-pannartz|Sweynheim & Pannartz|f|4
syncopate|Syncopate|d|47
syne|Syne|d|45678
syne-italic|Syne Italic|d|4
syne-mono|Syne Mono|m|4
syne-tactile|Syne Tactile|d|4
tabuna-sans|Tabuna Sans|s|123456789
tac-one|Tac One|d|4
taengja|Taengja|f|4
tagesschrift|Tagesschrift|d|4
tai-heritage-pro|Tai Heritage Pro|f|47
tajawal|Tajawal|s|2345789
talat|Talat|h|4
tamarack|Tamarack|s|47
tamil-terminal-mono|Tamil Terminal Mono|m|47
tamilam|Tamilam|s|345678
tangba-11|Tangba 11|d|47
tangba-12|Tangba 12|d|47
tangba-14|Tangba 14|d|47
tangba-16|Tangba 16|d|47
tangba-18|Tangba 18|d|47
tangba-24|Tangba 24|d|47
tangba-mono-11|Tangba Mono 11|d|47
tangba-mono-12|Tangba Mono 12|d|47
tangba-mono-14|Tangba Mono 14|d|47
tangba-mono-16|Tangba Mono 16|d|47
tangba-mono-18|Tangba Mono 18|d|47
tangba-mono-24|Tangba Mono 24|d|47
tangerine|Tangerine|h|47
tanugo-r|Tanugo-R|s|347
tanugo-s|Tanugo-S|s|2347
tapestry|Tapestry|d|4
taprom|Taprom|d|4
tasa-explorer|TASA Explorer|s|45678
tasa-orbiter|TASA Orbiter|s|45678
tauri|Tauri|d|4
tavana|Tavana|h|4
taviraj|Taviraj|d|123456789
teachers|Teachers|s|45678
techna-sans|Techna Sans|s|4
tecnica-a|Tecnica A|d|4
tecnica-b|Tecnica B|d|4
tekitou-poem|TekitouPoem|h|4
teko|Teko|d|34567
tekryno|Tekryno|d|4
tektur|Tektur|d|456789
teleportation-one|Teleportation One|d|4
telex|Telex|s|4
tenali-ramakrishna|Tenali Ramakrishna|s|4
tenor-sans|Tenor Sans|d|4
teriyake|Teriyake|s|12345679
terminalia|Terminalia|m|34567
terminex|Terminex|m|47
ternive|Ternive|s|3456789
ternive-mono|Ternive Mono|m|345678
tethera-mono|Tethera Mono|m|12345678
tethera-mono-nl|Tethera Mono NL|m|12345678
text-me-one|Text Me One|d|4
texturina|Texturina|d|123456789
thabit|Thabit|d|47
thasadith|Thasadith|d|47
the-girl-next-door|The Girl Next Door|d|4
the-nautigal|The Nautigal|d|47
thicccboi|THICCCBOI|s|13456789
thimir-cut|Thimir Cut|d|347
thinario|Thinario|s|1
thoorigai|Thoorigai|d|4
threadline-applique|Threadline Applique|d|47
threadline-chain|Threadline Chain|d|47
threadline-plain|Threadline Plain|d|4
threadline-running|Threadline Running|d|4
threadline-satin|Threadline Satin|d|47
threadline-woven|Threadline Woven|d|48
thyra-13|Thyra 13|d|4
tidegrid-mono|Tidegrid Mono|m|12345678
tidewater|Tidewater|s|47
tiejili-sc|Tiejili SC|d|4
tienne|Tienne|f|479
tiktok-sans|TikTok Sans|s|3456789
till-mono|Till Mono|m|47
till-text|Till Text|m|47
tillana|Tillana|d|45678
tilt-neon|Tilt Neon|d|4
tilt-prism|Tilt Prism|d|4
tilt-warp|Tilt Warp|d|4
timmana|Timmana|s|4
tinos|Tinos|f|47
tiny5|Tiny5|d|123456789
tiny5-code|Tiny5 Code|d|123456789
tiny5-duo|Tiny5 Duo|d|123456789
tiny5-mono|Tiny5 Mono|d|123456789
tip-tipa-variable|Tip Tipa Variable|d|34567
tiro-bangla|Tiro Bangla|f|4
tiro-devanagari-hindi|Tiro Devanagari Hindi|f|4
tiro-devanagari-marathi|Tiro Devanagari Marathi|f|4
tiro-devanagari-sanskrit|Tiro Devanagari Sanskrit|f|4
tiro-gurmukhi|Tiro Gurmukhi|f|4
tiro-kannada|Tiro Kannada|f|4
tiro-tamil|Tiro Tamil|f|4
tiro-telugu|Tiro Telugu|f|4
tirra|Tirra|h|456789
tishte-sans|Tishte Sans|s|45678
tishte-serif|Tishte Serif|f|47
titan-one|Titan One|d|4
titillium-web|Titillium Web|d|234679
toffee|Toffee|d|3456789
tomorrow|Tomorrow|d|123456789
torrens-serif|Torrens Serif|f|123456789
tourney|Tourney|d|123456789
trabeo|Trabeo|d|4
trabeo-bolt|Trabeo Bolt|d|4
trabeo-leaf|Trabeo Leaf|d|4
trabeo-line|Trabeo Line|d|4
trabeo-split|Trabeo Split|d|4
trabeo-star|Trabeo Star|d|4
trabeo-step|Trabeo Step|d|4
tracet-lligada|Tracet Lligada|h|47
tracet-lligada-dotted|Tracet Lligada Dotted|h|4
tracet-pal|Tracet Pal|h|1478
tracet-pal-dotted|Tracet Pal Dotted|h|4
trade-winds|Trade Winds|d|4
traf-typeface|Traf Typeface|s|4
trafiko-sans|Trafiko Sans|s|2345678
train-one|Train One|d|4
traveller-screen|Traveller Screen|s|4567
traveller-sign|Traveller Sign|s|4567
trickster|Trickster|d|4
tridecaseg-drop|Tridecaseg Drop|d|4
triodion|Triodion|d|4
trirong|Trirong|d|123456789
trispace|Trispace|s|12345678
trocchi|Trocchi|d|4
trochut|Trochut|d|47
truculenta|Truculenta|s|123456789
trykker|Trykker|f|4
tsukimi-rounded|Tsukimi Rounded|d|34567
tt2020-base|TT2020Base|m|4
tt2020-style-b|TT2020 Style B|m|4
tt2020-style-d|TT2020 Style D|m|4
tt2020-style-e|TT2020 Style E|m|4
tt2020-style-f|TT2020 Style F|m|4
tt2020-style-g|TT2020 Style G|m|4
tuffy|Tuffy|d|47
tuki-sans-display|Tuki Sans Display|s|3456789
tuki-sans-text|Tuki Sans Text|s|34567
tulpen-one|Tulpen One|d|4
tunel|Tunel|d|123456789
turkelton-two|Turkelton Two|s|12345678
turret-road|Turret Road|d|234578
turtle-smooth|Turtle Smooth|d|4
twinkle-star|Twinkle Star|d|4
tympan|Tympan|f|47
tynecut-grotesk|Tynecut Grotesk|s|3456789
typ0|typ0|s|457
typ0-display|typ0 Display|d|457
uberschriften|ÜBERSCHRIFTEN|d|3456789
ubuntu|Ubuntu|s|3457
ubuntu-condensed|Ubuntu Condensed|s|4
ubuntu-mono|Ubuntu Mono|m|47
ubuntu-sans|Ubuntu Sans|s|12345678
ubuntu-sans-mono|Ubuntu Sans Mono|m|4567
uchen|Uchen|d|4
ultra|Ultra|d|4
umdot-11|Umdot 11|d|47
umdot-12|Umdot 12|d|47
umdot-14|Umdot 14|d|47
umdot-16|Umdot 16|d|47
umdot-18|Umdot 18|d|47
umdot-24|Umdot 24|d|47
umdot-mono-11|Umdot Mono 11|d|47
umdot-mono-12|Umdot Mono 12|d|47
umdot-mono-14|Umdot Mono 14|d|47
umdot-mono-16|Umdot Mono 16|d|47
umdot-mono-18|Umdot Mono 18|d|47
umdot-mono-24|Umdot Mono 24|d|47
unageo|Unageo|s|3456789
unbounded|Unbounded|s|23456789
unbounded-sans|Unbounded Sans|d|4
uncial-antiqua|Uncial Antiqua|d|4
uncut-plan8|Uncut Plan8|s|4
uncut-sans|Uncut Sans|s|34567
undefined-medium|Undefined Medium|m|5
underdog|Underdog|d|4
unhinged-hand|Unhinged Hand|h|4
unica-one|Unica One|d|4
unifont|Unifont|s|4
unifrakturcook|UnifrakturCook|d|7
unifrakturmaguntia|UnifrakturMaguntia|d|4
unixel|unixel|d|4
unkempt|Unkempt|d|47
unlock|Unlock|d|4
unna|Unna|d|47
uoqmunthenkhung|UoqMunThenKhung|f|4
updock|Updock|d|4
urbanist|Urbanist|d|123456789
ursa|Ursa|f|47
utara|Utara|s|34567
vain|Vain|d|4
valley-sans|Valley Sans|s|123456789
vampiro-one|Vampiro One|d|4
varcoda-mono|Varcoda Mono|m|34567
varela|Varela|s|4
varela-round|Varela Round|s|4
varta|Varta|s|34567
vast-shadow|Vast Shadow|d|4
vazirmatn|Vazirmatn|s|123456789
vektra|Vektra|d|4
vellum|Vellum|f|47
vend-sans|Vend Sans|s|34567
vermiglione|Vermiglione|f|234567
vesper-libre|Vesper Libre|f|4579
viaoda-libre|Viaoda Libre|d|4
vibes|Vibes|d|4
vibes-mono|Vibes Mono|m|2345678
vibur|Vibur|h|4
victor-mono|Victor Mono|m|1234567
vidaloka|Vidaloka|f|4
vietnam-ui-mono|Vietnam UI Mono|m|12345678
vietnam-ui-sans|Vietnam UI Sans|s|123456789
vietnam-ui-serif|Vietnam UI Serif|f|23456789
viga|Viga|s|4
vigil|Vigil|s|23456789
vigil-serif|Vigil Serif|f|23456789
vikarna|Vikarna|s|123456789
vikarna-title|Vikarna Title|s|123456789
vilnius|Vilnius|f|4
vina-sans|Vina Sans|d|4
violet-sans|Violet Sans|s|4
virgil|Virgil|h|4
viriya|Viriya|d|4
voces|Voces|s|4
volkhov|Volkhov|f|47
vollkorn|Vollkorn|f|456789
vollkorn-sc|Vollkorn SC|f|4679
voltaire|Voltaire|d|4
voskresensky|Voskresensky|f|4
vt323|VT323|m|4
vtf-victorianna|VTF Victorianna|d|2
vujahday-script|Vujahday Script|d|4
vydno-hud|Vydno HUD|d|4567
vydno-mono|Vydno Mono|m|4567
vydno-sans|Vydno Sans|s|4567
vydno-ui|Vydno UI|s|4567
waiting-for-the-sunrise|Waiting for the Sunrise|d|4
waka-sans|Waka Sans|s|123456789
wallpoet|Wallpoet|d|4
walrus-manga|Walrus Manga|d|47
walter-turncoat|Walter Turncoat|d|4
wanted-sans|Wanted Sans|s|456789
wanted-sans-std|Wanted Sans Std|s|456789
warnes|Warnes|d|4
water-brush|Water Brush|d|4
waterfall|Waterfall|d|4
wattreya|Wattreya|s|4
wdxl-lubrifont-jp-n|WDXL Lubrifont JP N|s|4
wdxl-lubrifont-sc|WDXL Lubrifont SC|s|4
wdxl-lubrifont-tc|WDXL Lubrifont TC|s|4
wellfleet|Wellfleet|f|4
wend|Wend|s|123456789
wend-tail|Wend Tail|s|123456789
wendy-one|Wendy One|d|4
wharf|Wharf|s|3478
whisper|Whisper|d|4
wiggle-wiggle|Wiggle Wiggle|h|347
willoban-sans|WillOban Sans|s|123456789
win95fa|WIN95FA|d|4
windsong|WindSong|d|45
winky-rough|Winky Rough|d|3456789
winky-sans|Winky Sans|d|3456789
wire-one|Wire One|d|4
wittgenstein|Wittgenstein|f|456789
wix-madefor-display|Wix Madefor Display|d|45678
wix-madefor-text|Wix Madefor Text|s|45678
wonder-unit-sans|Wonder Unit Sans|s|3456789
woodbine|Woodbine|s|456789
work-sans|Work Sans|s|123456789
workbench|Workbench|d|4
wu3-segments|WU3 Segments|d|4
x10y12px-denki-chip-hangul|x10y12pxDenkiChipHangul|d|4
x12y12px-maru-minya|x12y12pxMaruMinya|d|4
x12y12px-maru-minya-hangul|x12y12pxMaruMinyaHangul|d|5
x5y8px-nega-clip|x5y8pxNegaClip|d|4
x5y8px-nega-tape|x5y8pxNegaTape|d|4
x8y12px-denki-chip|x8y12pxDenkiChip|d|4
xanh-mono|Xanh Mono|m|4
xiangcui-kesong|Xiangcui Kesong|f|4
xiaolai|Xiaolai|h|4
xiaolai-mono|Xiaolai Mono|m|4
xits|XITS|f|47
xiuzhenxiangsuti|XiuZhenXiangSuTi|d|4
xmind|Xmind|s|123456789
xoan|Xoan|h|47
xoan-net-dut|Xoan Net Dut|h|4
yafta|Yafta|d|4
yaldevi|Yaldevi|s|234567
yaldevi-colombo|Yaldevi Colombo|s|234567
yanone-kaffeesatz|Yanone Kaffeesatz|d|234567
yantar|Yantar|d|34567
yantramanav|Yantramanav|d|134579
yarndings-12|Yarndings 12|d|4
yarndings-12-charted|Yarndings 12 Charted|d|4
yarndings-20|Yarndings 20|d|4
yarndings-20-charted|Yarndings 20 Charted|d|4
yatra-one|Yatra One|d|4
yellowtail|Yellowtail|d|4
yeon-sung|Yeon Sung|d|4
yeseva-one|Yeseva One|d|4
yesteryear|Yesteryear|d|4
yfm|Y.F.M|h|4
yomogi|Yomogi|h|4
young-serif|Young Serif|f|4
yrsa|Yrsa|f|34567
ysabeau|Ysabeau|s|123456789
ysabeau-infant|Ysabeau Infant|s|123456789
ysabeau-office|Ysabeau Office|s|123456789
ysabeau-sc|Ysabeau SC|s|123456789
yshi-new-pen-shuti|YShiNewPen-Shuti|h|4
yuji-boku|Yuji Boku|f|4
yuji-hentaigana-akari|Yuji Hentaigana Akari|h|4
yuji-hentaigana-akebono|Yuji Hentaigana Akebono|h|4
yuji-mai|Yuji Mai|f|4
yuji-syuku|Yuji Syuku|f|4
yusei-magic|Yusei Magic|s|4
yuyu|Yuyu|d|4
yuyu-short|Yuyu Short|d|4
zain|Zain|s|234789
zainer|Zainer|f|4
zak-playful|Zak Playful|s|345679
zak-sans|Zak Sans|s|345679
zalando-sans|Zalando Sans|s|23456789
zalando-sans-expanded|Zalando Sans Expanded|s|23456789
zalando-sans-semiexpanded|Zalando Sans SemiExpanded|s|23456789
zarez|Zarez|f|45678
zcool-kuaile|ZCOOL KuaiLe|s|4
zcool-qingke-huangyou|ZCOOL QingKe HuangYou|s|4
zcool-xiaowei|ZCOOL XiaoWei|s|4
zen-antique|Zen Antique|f|4
zen-antique-soft|Zen Antique Soft|f|4
zen-dots|Zen Dots|d|4
zen-kaku-gothic-antique|Zen Kaku Gothic Antique|s|34579
zen-kaku-gothic-new|Zen Kaku Gothic New|s|34579
zen-kaku-stencil|Zen Kaku Stencil|d|4
zen-kurenaido|Zen Kurenaido|s|4
zen-loop|Zen Loop|d|4
zen-maru-gothic|Zen Maru Gothic|d|34579
zen-old-mincho|Zen Old Mincho|f|45679
zen-tokyo-zoo|Zen Tokyo Zoo|d|4
zenbones-mono|Zenbones Mono|m|123456789
zenith|Zenith|s|47
zenith-condensed|Zenith Condensed|s|47
zephirum|Zephirum|m|4
zeyada|Zeyada|d|4
zhenggedianhei-16|ZhengGeDianHei 16|d|4
zhi-mang-xing|Zhi Mang Xing|h|4
zilla-slab|Zilla Slab|f|34567
zilla-slab-highlight|Zilla Slab Highlight|f|47
zoellipse|Zoellipse|s|123456789
zoellipse-code|Zoellipse Code|m|12345678
zutat-sans|Zutat Sans|s|4567
zx-gamut|Zx Gamut|s|123456789`;

let all: FreeFont[] | null = null;
export const freeFonts = (): readonly FreeFont[] =>
  (all ??= LIST.split('\n').map((row) => {
    const [id, family, kind, weights] = row.split('|') as [string, string, FreeFontKind, string];
    return { id, family, kind, weights: [...weights].map((digit) => Number(digit) * 100) };
  }));

/** Where its file is, or null for a font that is not in the list. The address is never made from anything else. */
export function freeFontUrl(id: unknown, weight: unknown): string | null {
  const font = freeFonts().find((item) => item.id === id);
  return font && font.weights.includes(weight as number) ? `https://cdn.jsdelivr.net/fontsource/fonts/${font.id}@latest/latin-${String(weight)}-normal.ttf` : null;
}
