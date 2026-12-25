import SwiftUI

/// English display name for an ISO alpha-2 code (same names as web and Android).
func channelCountryName(_ code: String) -> String {
    Locale(identifier: "en_US").localizedString(forRegionCode: code) ?? code
}

/// Regional-indicator flag emoji for an ISO alpha-2 code.
func countryFlag(_ code: String) -> String {
    code.uppercased().unicodeScalars
        .compactMap { UnicodeScalar(0x1F1E6 + $0.value - 65) }
        .map { String($0) }
        .joined()
}

/// "Where to watch" card. Not shown when no channels are known — that does not mean the match is not televised.
struct WhereToWatchCard: View {
    @Environment(\.palette) private var c
    let channels: [ChannelGroup]

    var body: some View {
        if !channels.isEmpty {
            Card(spacing: Tokens.Spacing.sm) {
                SectionTitle("Where to watch")
                ForEach(channels, id: \.countryCode) { group in
                    HStack(alignment: .top, spacing: Tokens.Spacing.md) {
                        HStack(spacing: 6) {
                            Text(countryFlag(group.countryCode)).accessibilityHidden(true)
                            Text(channelCountryName(group.countryCode))
                                .appFont(Tokens.FontSize.sm, .semibold).foregroundStyle(c.foreground).lineLimit(1)
                        }
                        .frame(width: 128, alignment: .leading)
                        Text(group.labels.joined(separator: " · "))
                            .appFont(Tokens.FontSize.sm).foregroundStyle(c.mutedForeground)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .padding(.vertical, Tokens.Spacing.xs)
                    .accessibilityElement(children: .combine)
                }
            }
        }
    }
}
