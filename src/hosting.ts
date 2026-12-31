/**
 * What the assistant says right after the customer likes the preview: how the
 * finished website gets online. Cyavo offers no hosting itself.
 */

/** Websites that are plain files, or websites with their own server part (web apps, admin dashboard). */
export type HostingKind = "files" | "server";

const TEXTS: Record<string, Record<HostingKind, string>> = {
  en: {
    files: `I'm glad you like the preview! Your offer is here in the chat.

**How your website goes online**
We don't offer hosting ourselves. After payment you receive all files and put them online with a provider of your choice:
- **Easiest:** Netlify or Cloudflare Pages. Create an account and upload the folder with your files. The free plan is usually enough for a small website.
- **Classic:** a web hosting package, for example from IONOS or Hostinger. Upload all files to the main folder of your website there.
- **Your own address:** you can register a domain such as your-name.com with the same provider.

Always upload all files and folders and don't rename anything: then all subpages work too. Just ask me here if anything is unclear.`,
    server: `I'm glad you like the preview! Your offer is here in the chat.

**How your website goes online**
We don't offer hosting ourselves. After payment you receive all files. Your website has its own server part with a database, so simple web space is not enough: you need hosting that runs Node.js.
- **Your own small server (VPS):** for example from Hetzner, netcup or IONOS, usually for a few euros a month.
- **Less to look after:** platforms such as Railway or Render. Choose a plan with permanent storage there, so that your data is kept.
- **Your own address:** you can register a domain such as your-name.com with most of these providers.

Step-by-step instructions are included (README.md). If you have never set up a server, it is best to ask someone with experience for the first setup. Just ask me here if anything is unclear.`,
  },
  de: {
    files: `Schön, dass Ihnen die Vorschau gefällt! Ihr Angebot finden Sie hier im Chat.

**So kommt Ihre Website online**
Wir bieten selbst kein Hosting an. Nach der Zahlung erhalten Sie alle Dateien und stellen sie bei einem Anbieter Ihrer Wahl online:
- **Am einfachsten:** Netlify oder Cloudflare Pages. Sie legen ein Konto an und laden den Ordner mit Ihren Dateien hoch. Für eine kleine Website reicht meist der kostenlose Tarif.
- **Klassisch:** ein Webhosting-Paket, zum Beispiel bei World4You, IONOS oder Hostinger. Dort laden Sie alle Dateien in den Hauptordner Ihrer Website hoch.
- **Eigene Adresse:** Eine Domain wie ihr-name.at können Sie beim selben Anbieter registrieren.

Laden Sie immer alle Dateien und Ordner hoch und benennen Sie nichts um: Dann funktionieren auch alle Unterseiten. Wenn etwas unklar ist, fragen Sie mich einfach hier.`,
    server: `Schön, dass Ihnen die Vorschau gefällt! Ihr Angebot finden Sie hier im Chat.

**So kommt Ihre Website online**
Wir bieten selbst kein Hosting an. Nach der Zahlung erhalten Sie alle Dateien. Ihre Website hat einen eigenen Server-Teil mit Datenbank, deshalb reicht einfacher Webspace nicht: Sie brauchen ein Hosting, auf dem Node.js läuft.
- **Eigener kleiner Server (VPS):** zum Beispiel bei Hetzner, netcup oder IONOS, meist für ein paar Euro im Monat.
- **Weniger Aufwand:** Plattformen wie Railway oder Render. Wählen Sie dort einen Tarif mit dauerhaftem Speicher, damit Ihre Daten erhalten bleiben.
- **Eigene Adresse:** Eine Domain wie ihr-name.at können Sie bei den meisten dieser Anbieter registrieren.

Eine Schritt-für-Schritt-Anleitung liegt bei (README.md). Wenn Sie noch nie einen Server eingerichtet haben, lassen Sie sich beim ersten Mal am besten von jemandem mit Erfahrung helfen. Wenn etwas unklar ist, fragen Sie mich einfach hier.`,
  },
  es: {
    files: `¡Me alegra que le guste la vista previa! Su oferta está aquí en el chat.

**Cómo publicar su web**
Nosotros no ofrecemos alojamiento. Después del pago recibe todos los archivos y los publica con el proveedor que prefiera:
- **Lo más fácil:** Netlify o Cloudflare Pages. Cree una cuenta y suba la carpeta con sus archivos. Para una web pequeña suele bastar el plan gratuito.
- **Clásico:** un paquete de alojamiento web, por ejemplo de IONOS o Hostinger. Suba allí todos los archivos a la carpeta principal de su web.
- **Dirección propia:** puede registrar un dominio como su-nombre.es con el mismo proveedor.

Suba siempre todos los archivos y carpetas y no cambie ningún nombre: así funcionan también todas las subpáginas. Si algo no está claro, pregúnteme aquí.`,
    server: `¡Me alegra que le guste la vista previa! Su oferta está aquí en el chat.

**Cómo publicar su web**
Nosotros no ofrecemos alojamiento. Después del pago recibe todos los archivos. Su web tiene su propia parte de servidor con base de datos, así que un alojamiento sencillo no basta: necesita uno que ejecute Node.js.
- **Un pequeño servidor propio (VPS):** por ejemplo de Hetzner, netcup o IONOS, normalmente por unos pocos euros al mes.
- **Menos mantenimiento:** plataformas como Railway o Render. Elija allí un plan con almacenamiento permanente para conservar sus datos.
- **Dirección propia:** puede registrar un dominio como su-nombre.es con la mayoría de estos proveedores.

Se incluyen instrucciones paso a paso (README.md). Si nunca ha configurado un servidor, lo mejor es pedir ayuda a alguien con experiencia la primera vez. Si algo no está claro, pregúnteme aquí.`,
  },
  fr: {
    files: `Ravi que l'aperçu vous plaise ! Votre offre se trouve ici, dans le chat.

**Comment mettre votre site en ligne**
Nous ne proposons pas d'hébergement. Après le paiement, vous recevez tous les fichiers et les mettez en ligne chez le fournisseur de votre choix :
- **Le plus simple :** Netlify ou Cloudflare Pages. Créez un compte et importez le dossier contenant vos fichiers. L'offre gratuite suffit généralement pour un petit site.
- **Classique :** une offre d'hébergement web, par exemple chez IONOS ou Hostinger. Déposez-y tous les fichiers dans le dossier principal de votre site.
- **Votre propre adresse :** vous pouvez enregistrer un domaine comme votre-nom.fr chez le même fournisseur.

Importez toujours tous les fichiers et dossiers et ne renommez rien : toutes les sous-pages fonctionneront aussi. Si quelque chose n'est pas clair, posez-moi la question ici.`,
    server: `Ravi que l'aperçu vous plaise ! Votre offre se trouve ici, dans le chat.

**Comment mettre votre site en ligne**
Nous ne proposons pas d'hébergement. Après le paiement, vous recevez tous les fichiers. Votre site a sa propre partie serveur avec une base de données, un hébergement simple ne suffit donc pas : il vous faut un hébergement qui exécute Node.js.
- **Votre propre petit serveur (VPS) :** par exemple chez Hetzner, netcup ou IONOS, généralement pour quelques euros par mois.
- **Moins d'entretien :** des plateformes comme Railway ou Render. Choisissez-y une offre avec stockage permanent pour conserver vos données.
- **Votre propre adresse :** vous pouvez enregistrer un domaine comme votre-nom.fr chez la plupart de ces fournisseurs.

Des instructions pas à pas sont incluses (README.md). Si vous n'avez jamais configuré de serveur, le mieux est de vous faire aider la première fois par une personne expérimentée. Si quelque chose n'est pas clair, posez-moi la question ici.`,
  },
  it: {
    files: `Mi fa piacere che l'anteprima Le piaccia! Trova la Sua offerta qui nella chat.

**Come mettere online il Suo sito**
Noi non offriamo hosting. Dopo il pagamento riceve tutti i file e li mette online presso il fornitore che preferisce:
- **Più semplice:** Netlify o Cloudflare Pages. Crei un account e carichi la cartella con i Suoi file. Per un sito piccolo di solito basta il piano gratuito.
- **Classico:** un pacchetto di web hosting, per esempio di IONOS o Hostinger. Carichi lì tutti i file nella cartella principale del sito.
- **Indirizzo proprio:** può registrare un dominio come suo-nome.it presso lo stesso fornitore.

Carichi sempre tutti i file e le cartelle e non rinomini nulla: così funzionano anche tutte le sottopagine. Se qualcosa non è chiaro, me lo chieda qui.`,
    server: `Mi fa piacere che l'anteprima Le piaccia! Trova la Sua offerta qui nella chat.

**Come mettere online il Suo sito**
Noi non offriamo hosting. Dopo il pagamento riceve tutti i file. Il Suo sito ha una propria parte server con database, quindi un semplice spazio web non basta: serve un hosting che esegua Node.js.
- **Un piccolo server proprio (VPS):** per esempio di Hetzner, netcup o IONOS, di solito per pochi euro al mese.
- **Meno manutenzione:** piattaforme come Railway o Render. Scelga lì un piano con memoria permanente, così i Suoi dati restano salvati.
- **Indirizzo proprio:** può registrare un dominio come suo-nome.it presso la maggior parte di questi fornitori.

Le istruzioni passo passo sono incluse (README.md). Se non ha mai configurato un server, la prima volta è meglio farsi aiutare da una persona esperta. Se qualcosa non è chiaro, me lo chieda qui.`,
  },
  pt: {
    files: `Fico contente por gostar da pré-visualização! A sua proposta está aqui no chat.

**Como colocar o seu site online**
Nós não oferecemos alojamento. Depois do pagamento, recebe todos os ficheiros e coloca-os online no fornecedor que preferir:
- **Mais fácil:** Netlify ou Cloudflare Pages. Crie uma conta e carregue a pasta com os seus ficheiros. Para um site pequeno, o plano gratuito costuma bastar.
- **Clássico:** um pacote de alojamento web, por exemplo da IONOS ou da Hostinger. Carregue aí todos os ficheiros para a pasta principal do seu site.
- **Endereço próprio:** pode registar um domínio como o-seu-nome.pt no mesmo fornecedor.

Carregue sempre todos os ficheiros e pastas e não mude nenhum nome: assim todas as subpáginas também funcionam. Se algo não estiver claro, pergunte-me aqui.`,
    server: `Fico contente por gostar da pré-visualização! A sua proposta está aqui no chat.

**Como colocar o seu site online**
Nós não oferecemos alojamento. Depois do pagamento, recebe todos os ficheiros. O seu site tem uma parte de servidor própria com base de dados, por isso um alojamento simples não chega: precisa de um que execute Node.js.
- **Um pequeno servidor próprio (VPS):** por exemplo da Hetzner, da netcup ou da IONOS, normalmente por alguns euros por mês.
- **Menos manutenção:** plataformas como a Railway ou a Render. Escolha aí um plano com armazenamento permanente, para que os seus dados sejam guardados.
- **Endereço próprio:** pode registar um domínio como o-seu-nome.pt na maioria destes fornecedores.

As instruções passo a passo estão incluídas (README.md). Se nunca configurou um servidor, o melhor é pedir ajuda a alguém com experiência da primeira vez. Se algo não estiver claro, pergunte-me aqui.`,
  },
  nl: {
    files: `Fijn dat de preview u bevalt! Uw offerte staat hier in de chat.

**Zo komt uw website online**
Wij bieden zelf geen hosting aan. Na de betaling ontvangt u alle bestanden en zet u ze online bij een aanbieder naar keuze:
- **Het makkelijkst:** Netlify of Cloudflare Pages. Maak een account aan en upload de map met uw bestanden. Voor een kleine website is het gratis abonnement meestal genoeg.
- **Klassiek:** een webhostingpakket, bijvoorbeeld bij IONOS of Hostinger. Upload daar alle bestanden naar de hoofdmap van uw website.
- **Eigen adres:** een domein zoals uw-naam.nl kunt u bij dezelfde aanbieder registreren.

Upload altijd alle bestanden en mappen en hernoem niets: dan werken ook alle subpagina's. Is iets onduidelijk, vraag het mij dan gewoon hier.`,
    server: `Fijn dat de preview u bevalt! Uw offerte staat hier in de chat.

**Zo komt uw website online**
Wij bieden zelf geen hosting aan. Na de betaling ontvangt u alle bestanden. Uw website heeft een eigen servergedeelte met database, dus eenvoudige webruimte is niet genoeg: u hebt hosting nodig waarop Node.js draait.
- **Een eigen kleine server (VPS):** bijvoorbeeld bij Hetzner, netcup of IONOS, meestal voor een paar euro per maand.
- **Minder onderhoud:** platforms zoals Railway of Render. Kies daar een abonnement met permanente opslag, zodat uw gegevens bewaard blijven.
- **Eigen adres:** een domein zoals uw-naam.nl kunt u bij de meeste van deze aanbieders registreren.

Een stapsgewijze handleiding zit erbij (README.md). Hebt u nog nooit een server ingericht, laat u dan de eerste keer het best helpen door iemand met ervaring. Is iets onduidelijk, vraag het mij dan gewoon hier.`,
  },
  pl: {
    files: `Cieszę się, że podgląd się Państwu podoba! Oferta znajduje się tutaj na czacie.

**Jak umieścić stronę w internecie**
Sami nie oferujemy hostingu. Po płatności otrzymają Państwo wszystkie pliki i umieszczą je u wybranego dostawcy:
- **Najprościej:** Netlify lub Cloudflare Pages. Wystarczy założyć konto i przesłać folder z plikami. Dla małej strony zwykle wystarcza plan bezpłatny.
- **Klasycznie:** pakiet hostingowy, na przykład w IONOS lub Hostinger. Wszystkie pliki należy przesłać do głównego folderu strony.
- **Własny adres:** domenę taką jak twoja-nazwa.pl można zarejestrować u tego samego dostawcy.

Proszę zawsze przesyłać wszystkie pliki i foldery i nie zmieniać nazw: wtedy działają też wszystkie podstrony. Jeśli coś jest niejasne, proszę pytać tutaj.`,
    server: `Cieszę się, że podgląd się Państwu podoba! Oferta znajduje się tutaj na czacie.

**Jak umieścić stronę w internecie**
Sami nie oferujemy hostingu. Po płatności otrzymają Państwo wszystkie pliki. Strona ma własną część serwerową z bazą danych, dlatego zwykły hosting nie wystarczy: potrzebny jest taki, na którym działa Node.js.
- **Własny mały serwer (VPS):** na przykład w Hetzner, netcup lub IONOS, zwykle za kilka euro miesięcznie.
- **Mniej obsługi:** platformy takie jak Railway lub Render. Proszę wybrać tam plan z trwałą pamięcią, aby dane zostały zachowane.
- **Własny adres:** domenę taką jak twoja-nazwa.pl można zarejestrować u większości tych dostawców.

Instrukcja krok po kroku jest dołączona (README.md). Jeśli nigdy nie konfigurowali Państwo serwera, za pierwszym razem najlepiej poprosić o pomoc kogoś z doświadczeniem. Jeśli coś jest niejasne, proszę pytać tutaj.`,
  },
  tr: {
    files: `Önizlemeyi beğenmenize sevindim! Teklifiniz burada, sohbette.

**Web siteniz nasıl yayına girer**
Biz barındırma (hosting) hizmeti sunmuyoruz. Ödemeden sonra tüm dosyaları alır ve istediğiniz sağlayıcıda yayınlarsınız:
- **En kolayı:** Netlify veya Cloudflare Pages. Bir hesap açıp dosyalarınızın bulunduğu klasörü yükleyin. Küçük bir site için genellikle ücretsiz plan yeterlidir.
- **Klasik:** örneğin IONOS veya Hostinger'dan bir web hosting paketi. Tüm dosyaları sitenizin ana klasörüne yükleyin.
- **Kendi adresiniz:** adiniz.com gibi bir alan adını aynı sağlayıcıdan alabilirsiniz.

Her zaman tüm dosya ve klasörleri yükleyin ve hiçbir adı değiştirmeyin: böylece tüm alt sayfalar da çalışır. Anlaşılmayan bir şey olursa bana buradan sorun.`,
    server: `Önizlemeyi beğenmenize sevindim! Teklifiniz burada, sohbette.

**Web siteniz nasıl yayına girer**
Biz barındırma (hosting) hizmeti sunmuyoruz. Ödemeden sonra tüm dosyaları alırsınız. Web sitenizin veritabanlı kendi sunucu bölümü var, bu yüzden basit bir web alanı yetmez: Node.js çalıştıran bir hosting gerekir.
- **Kendi küçük sunucunuz (VPS):** örneğin Hetzner, netcup veya IONOS'ta, genellikle ayda birkaç euro.
- **Daha az bakım:** Railway veya Render gibi platformlar. Verilerinizin saklanması için kalıcı depolamalı bir plan seçin.
- **Kendi adresiniz:** adiniz.com gibi bir alan adını bu sağlayıcıların çoğundan alabilirsiniz.

Adım adım talimatlar dosyalara dahildir (README.md). Daha önce hiç sunucu kurmadıysanız, ilk seferde deneyimli birinden yardım almanız en iyisidir. Anlaşılmayan bir şey olursa bana buradan sorun.`,
  },
};

export const hostingText = (lang: string, kind: HostingKind): string => (TEXTS[lang] ?? TEXTS.en)[kind];
