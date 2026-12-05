Pod::Spec.new do |s|
  s.name           = 'PhotoRecognition'
  s.version        = '1.0.0'
  s.summary        = 'Reconnaissance des photos sur le téléphone (Vision)'
  s.description    = 'Étiquettes d’image et texte du ticket de caisse, sur l’appareil (lot 30, ADR 0039).'
  s.author         = 'Splash360'
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = {
    :ios => '16.4'
  }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'Vision'

  # Swift/Objective-C compatibility
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
