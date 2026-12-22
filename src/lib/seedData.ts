import { SocialState } from '../types/social';

export const DEMO_CURRENT_USER_ID = 'user-camille';

const now = Date.now();
const minsAgo = (m: number) => new Date(now - m * 60_000).toISOString();
const hoursAgo = (h: number) => new Date(now - h * 3_600_000).toISOString();
const daysAgo = (d: number) => new Date(now - d * 86_400_000).toISOString();

export const INITIAL_DEMO_STATE: SocialState = {
  profiles: [
    {
      id: 'user-camille',
      username: 'camille_l',
      display_name: 'Camille Laurent',
      bio: 'Curieuse de tout, ici pour lire, partager des photos du quotidien et discuter tranquillement.',
      avatar_url: '',
      created_at: daysAgo(45),
    },
    {
      id: 'user-clara',
      username: 'claramoreau',
      display_name: 'Clara Moreau',
      bio: 'Notes matinales, vie de quartier et actualités commentées simplement. Basée à Paris.',
      avatar_url: '/src/assets/images/avatar_clara_1797970887030.jpg',
      created_at: daysAgo(120),
    },
    {
      id: 'user-karim',
      username: 'karim_tech',
      display_name: 'Karim Benali',
      bio: 'Adepte d’outils numériques légers, de sobriété mobile et d’applis pratiques au quotidien.',
      avatar_url: '/src/assets/images/avatar_karim_1797970888984.jpg',
      created_at: daysAgo(98),
    },
    {
      id: 'user-nadia',
      username: 'nadia_photo',
      display_name: 'Nadia Haddad',
      bio: 'Balades photo et carnets de rue entre Lyon, Marseille et ailleurs.',
      avatar_url: '/src/assets/images/avatar_nadia_1797970888576.jpg',
      created_at: daysAgo(84),
    },
    {
      id: 'user-julien',
      username: 'julien_m',
      display_name: 'Julien Mercier',
      bio: 'Blagues courtes de bureau, café filtre et matchs du dimanche.',
      avatar_url: '',
      created_at: daysAgo(32),
    },
    {
      id: 'user-lea',
      username: 'lea_dupont',
      display_name: 'Léa Dupont',
      bio: 'Passionnée de livres, de débats constructifs et de bonnes adresses de quartier.',
      avatar_url: '',
      created_at: daysAgo(21),
    },
  ],
  posts: [
    {
      id: 'post-1',
      user_id: 'user-clara',
      content:
        'Un café allongé, un carnet papier et vingt minutes sans notifications avant que la ville ne s’accélère. Petite question pour démarrer la semaine : quel est votre rituel du matin qui vous fait vraiment du bien ?',
      topic: 'Lifestyle',
      image_url: '/src/assets/images/post_paris_cafe_1797970889272.jpg',
      image_size_kb: 142,
      video_url: null,
      created_at: minsAgo(28),
    },
    {
      id: 'post-2',
      user_id: 'user-karim',
      content:
        'On sous-estime l’impact du poids d’une page web sur une connexion 4G moyenne. En compressant systématiquement les photos avant l’envoi et en évitant la lecture automatique de vidéos, une appli devient instantanée même dans le métro.',
      topic: 'Tech',
      image_url: '/src/assets/images/post_workspace_tech_1797970888093.jpg',
      image_size_kb: 118,
      video_url: null,
      created_at: hoursAgo(2),
    },
    {
      id: 'post-3',
      user_id: 'user-julien',
      content:
        'Mon collègue a écrit « réunion rapide de 5 minutes » dans l’agenda. Je prends ma gourde, un sandwich et une tente au cas où.',
      topic: 'Humour',
      image_url: null,
      image_size_kb: null,
      video_url: null,
      created_at: hoursAgo(4),
    },
    {
      id: 'post-4',
      user_id: 'user-nadia',
      content:
        'Dernière lumière sur les toits de Lyon et la Saône hier soir. Les dix minutes entre le coucher du soleil et l’allumage des ponts restent mon moment préféré pour marcher sans destination précise.',
      topic: 'Lifestyle',
      image_url: '/src/assets/images/post_lyon_sunset_1797970890816.jpg',
      image_size_kb: 164,
      video_url: null,
      created_at: hoursAgo(7),
    },
    {
      id: 'post-5',
      user_id: 'user-clara',
      content:
        'Plusieurs municipalités testent cette année des bibliothèques de rue ouvertes tard le soir et des tiers-lieux gratuits pour les jeunes et les télétravailleurs. Voici un reportage vidéo clair sur ce qui fonctionne vraiment.',
      topic: 'Actualités',
      image_url: null,
      image_size_kb: null,
      video_url: 'https://www.arte.tv/fr/videos/RC-021048/villes-de-demain/',
      created_at: hoursAgo(11),
    },
    {
      id: 'post-6',
      user_id: 'user-lea',
      content:
        'Vrai débat du soir : préférez-vous un réseau social calme avec des publications chronologiques qu’on a le temps de lire, ou un flux infini qui devine vos envies ? J’ai clairement choisi mon camp.',
      topic: 'Discussions',
      image_url: null,
      image_size_kb: null,
      video_url: null,
      created_at: daysAgo(1),
    },
    {
      id: 'post-7',
      user_id: 'user-karim',
      content:
        'J’ai partagé un court résumé vidéo sur comment installer une web app (PWA) sur Android et iPhone en 10 secondes sans passer par un store. Ultra pratique pour économiser de la place sur son téléphone.',
      topic: 'Tech',
      image_url: null,
      image_size_kb: null,
      video_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      created_at: daysAgo(2),
    },
  ],
  comments: [
    {
      id: 'cmt-1',
      post_id: 'post-1',
      user_id: 'user-lea',
      content: 'Marcher 15 minutes à pied sans écouteurs avant d’ouvrir mes messages, ça change tout.',
      created_at: minsAgo(16),
    },
    {
      id: 'cmt-2',
      post_id: 'post-1',
      user_id: 'user-camille',
      content: 'Tellement d’accord avec le carnet papier ! Le café en terrasse aide beaucoup aussi.',
      created_at: minsAgo(9),
    },
    {
      id: 'cmt-3',
      post_id: 'post-2',
      user_id: 'user-nadia',
      content: 'J’avais un peu peur de la compression sur mes photos, mais bien réglée en WebP la différence visuelle est quasi invisible.',
      created_at: hoursAgo(1),
    },
    {
      id: 'cmt-4',
      post_id: 'post-3',
      user_id: 'user-clara',
      content: 'Spoiler : elle va durer 47 minutes et finir par « on se refait un point rapide jeudi ».',
      created_at: hoursAgo(3),
    },
    {
      id: 'cmt-5',
      post_id: 'post-6',
      user_id: 'user-karim',
      content: 'Flux chronologique à 100 %. Pouvoir fermer l’appli en se disant « j’ai tout vu » est reposant.',
      created_at: hoursAgo(19),
    },
  ],
  likes: [
    { post_id: 'post-1', user_id: 'user-camille' },
    { post_id: 'post-1', user_id: 'user-karim' },
    { post_id: 'post-1', user_id: 'user-nadia' },
    { post_id: 'post-1', user_id: 'user-lea' },
    { post_id: 'post-2', user_id: 'user-clara' },
    { post_id: 'post-2', user_id: 'user-lea' },
    { post_id: 'post-2', user_id: 'user-julien' },
    { post_id: 'post-3', user_id: 'user-camille' },
    { post_id: 'post-3', user_id: 'user-clara' },
    { post_id: 'post-3', user_id: 'user-karim' },
    { post_id: 'post-3', user_id: 'user-nadia' },
    { post_id: 'post-3', user_id: 'user-lea' },
    { post_id: 'post-4', user_id: 'user-clara' },
    { post_id: 'post-4', user_id: 'user-camille' },
    { post_id: 'post-5', user_id: 'user-lea' },
    { post_id: 'post-6', user_id: 'user-karim' },
    { post_id: 'post-6', user_id: 'user-clara' },
    { post_id: 'post-7', user_id: 'user-julien' },
  ],
  follows: [
    { user_id: 'user-camille', following_id: 'user-clara' },
    { user_id: 'user-camille', following_id: 'user-karim' },
    { user_id: 'user-lea', following_id: 'user-clara' },
    { user_id: 'user-lea', following_id: 'user-nadia' },
    { user_id: 'user-julien', following_id: 'user-clara' },
    { user_id: 'user-karim', following_id: 'user-nadia' },
    { user_id: 'user-nadia', following_id: 'user-clara' },
    { user_id: 'user-clara', following_id: 'user-karim' },
  ],
  bookmarks: [
    { post_id: 'post-2', user_id: 'user-camille' },
  ],
  reports: [],
  payments: [],
};
