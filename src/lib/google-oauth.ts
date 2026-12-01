import { env } from './env';

export const googleCookieDomain = () => `.${env('ROOT_DOMAIN').split(':')[0]}`;
