#!/bin/bash
# Claude Voice App - Rebuild & Install Script
# Run this when the app expires (every 7 days with free Apple account)

cd "$(dirname "$0")"

echo "🔨 Building Claude Voice..."
cd ios
xcodebuild -workspace ClaudeVoice.xcworkspace \
  -scheme ClaudeVoice \
  -configuration Release \
  -destination "id=00008140-001E650E28A2201C" \
  ENABLE_USER_SCRIPT_SANDBOXING=NO \
  DEVELOPMENT_TEAM=8J4D6S9R2T \
  -allowProvisioningUpdates \
  -quiet

if [ $? -eq 0 ]; then
  echo "📲 Installing to iPhone..."
  xcrun devicectl device install app \
    --device "00008140-001E650E28A2201C" \
    ~/Library/Developer/Xcode/DerivedData/ClaudeVoice-*/Build/Products/Release-iphoneos/ClaudeVoice.app
  echo "✅ Done! Open Claude Voice on your iPhone."
else
  echo "❌ Build failed. Make sure iPhone is connected."
fi
