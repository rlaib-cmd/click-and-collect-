import ExpoModulesCore
import ImageIO
import UIKit
import Vision

/// Photo illisible (fichier absent, format inconnu).
internal final class ImageUnreadableException: GenericException<String> {
  override var reason: String {
    "Photo illisible : \(param)"
  }
}

/// Échec de la reconnaissance par Vision.
internal final class RecognitionFailedException: GenericException<String> {
  override var reason: String {
    "Reconnaissance impossible : \(param)"
  }
}

/// Reconnaissance des photos sur le téléphone (lot 30, ADR 0039), iOS : framework Vision
/// d'Apple, sur l'appareil (aucun appel réseau). La photo est lue depuis son fichier local,
/// jamais envoyée ni conservée par le module.
public class PhotoRecognitionModule: Module {
  private static let minConfidence: Float = 0.3
  private static let maxLabels = 25

  public func definition() -> ModuleDefinition {
    Name("PhotoRecognition")

    /// Étiquettes de l'image (identifiants anglais de Vision), confiance entre 0 et 1.
    AsyncFunction("labelImage") { (uri: URL) -> [[String: Any]] in
      let handler = try Self.requestHandler(uri)
      let request = VNClassifyImageRequest()
      do {
        try handler.perform([request])
      } catch {
        throw RecognitionFailedException(error.localizedDescription)
      }
      let observations = request.results ?? []
      return observations
        .filter { $0.confidence >= Self.minConfidence }
        .sorted { $0.confidence > $1.confidence }
        .prefix(Self.maxLabels)
        .map { ["label": $0.identifier, "confidence": Double($0.confidence)] }
    }

    /// Texte de l'image, reconnaissance précise en français, lignes de haut en bas.
    AsyncFunction("recognizeText") { (uri: URL) -> [String: Any] in
      let handler = try Self.requestHandler(uri)
      let request = VNRecognizeTextRequest()
      request.recognitionLevel = .accurate
      request.recognitionLanguages = ["fr-FR"]
      // Pas de correction linguistique : elle « corrigerait » l'identifiant hexadécimal du ticket.
      request.usesLanguageCorrection = false
      do {
        try handler.perform([request])
      } catch {
        throw RecognitionFailedException(error.localizedDescription)
      }
      // Coordonnées normalisées, origine en bas à gauche : tri de haut en bas, puis de gauche à droite.
      let observations = (request.results ?? []).sorted { a, b in
        let dy = a.boundingBox.midY - b.boundingBox.midY
        if abs(dy) > 0.01 { return dy > 0 }
        return a.boundingBox.minX < b.boundingBox.minX
      }
      let lines = observations.compactMap { $0.topCandidates(1).first?.string }
      return ["text": lines.joined(separator: "\n"), "lines": lines]
    }
  }

  /// Image du fichier local, avec son orientation (photo prise en portrait).
  private static func requestHandler(_ uri: URL) throws -> VNImageRequestHandler {
    guard uri.isFileURL,
      let image = UIImage(contentsOfFile: uri.path),
      let cgImage = image.cgImage
    else {
      throw ImageUnreadableException(uri.lastPathComponent)
    }
    return VNImageRequestHandler(
      cgImage: cgImage,
      orientation: CGImagePropertyOrientation(image.imageOrientation),
      options: [:]
    )
  }
}

extension CGImagePropertyOrientation {
  init(_ orientation: UIImage.Orientation) {
    switch orientation {
    case .up: self = .up
    case .upMirrored: self = .upMirrored
    case .down: self = .down
    case .downMirrored: self = .downMirrored
    case .left: self = .left
    case .leftMirrored: self = .leftMirrored
    case .right: self = .right
    case .rightMirrored: self = .rightMirrored
    @unknown default: self = .up
    }
  }
}
