import { useLanguage } from '../../../i18n/LanguageContext'
import { factoryTranslations } from '../utils/translations'

export function useFactoryText() {
  const { language } = useLanguage()
  return factoryTranslations[language] ?? factoryTranslations.en
}
